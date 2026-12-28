"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { es } from "@/i18n/es";
import { controlOwnsKey, playAudio } from "@/lib/media";
import { clipBounds, currentVerseIndex, formatClock } from "@/lib/sync";
import { type LogListening, useListeningTime } from "@/lib/use-listening-time";
import type { ChapterView } from "@/schemas/content";
import type { MineResult, MineVerseInput } from "@/schemas/learning";
import { Icon } from "./icons";
import { DEFAULT_SPEED, SpeedPicker, type Speed } from "./SpeedPicker";
import { VerseItem } from "./VerseItem";

type Props = {
  chapter: ChapterView;
  mineVerse: (input: MineVerseInput) => Promise<MineResult>;
  logListening?: LogListening;
  /** Admins only (S-015, S-016). */
  editHref?: string;
};

export function Reader({ chapter, mineVerse, logListening, editHref }: Props) {
  const { verses } = chapter;
  /** Numbers skipped by this version, such as John 5:4 in the BSB. */
  const omitted = verses.flatMap((v, i) => {
    const previous = verses[i - 1]?.n ?? 0;
    return Array.from({ length: v.n - previous - 1 }, (_, k) => previous + 1 + k);
  });
  const audioRef = useRef<HTMLAudioElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  /** Verse being repeated, or null. A ref because the animation loop reads it on every frame. */
  const repeating = useRef<number | null>(null);
  /** Verse we jumped to: stays current during the short lead-in before its first word. */
  const jumpedTo = useRef<number | null>(null);
  /** The seek bar was moved: bring the verse into view even while paused. */
  const scrubbed = useRef(false);
  const barRef = useRef<HTMLInputElement>(null);

  const [index, setIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  useListeningTime(playing, logListening);
  const [repeat, setRepeat] = useState(false);
  const [speed, setSpeed] = useState<Speed>(DEFAULT_SPEED);
  const [showEn, setShowEn] = useState(true);
  const [showEs, setShowEs] = useState(true);
  const [mined, setMined] = useState<ReadonlySet<string>>(() => new Set(chapter.minedRefs));
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState("");
  const [audioFailed, setAudioFailed] = useState(false);
  const [durationMs, setDurationMs] = useState(chapter.audio.durationMs);
  /** Whole seconds played: the clock only needs to render once per second. */
  const [second, setSecond] = useState(0);

  /** Moves the seek bar and the narrated-verse progress to `time`, without re-rendering every frame. */
  const showTime = useCallback(
    (time: number) => {
      // An uncontrolled input: React would otherwise re-render the whole chapter on every frame.
      if (barRef.current) barRef.current.value = String(Math.round(time));
      setSecond(Math.floor(Math.max(0, time) / 1000));
      const now = verses[currentVerseIndex(verses, time)];
      const progress = now ? Math.min(1, (time - now.startMs) / (now.endMs - now.startMs)) : 0;
      listRef.current?.style.setProperty("--progress", String(progress));
    },
    [verses],
  );

  const play = useCallback(() => {
    if (audioRef.current) playAudio(audioRef.current, () => setAudioFailed(true));
  }, []);

  const seek = useCallback(
    (target: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.currentTime = clipBounds(verses, target).startMs / 1000;
      jumpedTo.current = target;
      setIndex(target);
    },
    [verses],
  );

  const goTo = useCallback(
    (target: number) => {
      const next = Math.min(Math.max(target, 0), verses.length - 1);
      if (repeating.current !== null) repeating.current = next;
      seek(next);
      play();
    },
    [play, seek, verses.length],
  );

  const tick = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const time = audio.currentTime * 1000;
    if (repeating.current !== null && time >= clipBounds(verses, repeating.current).endMs) {
      seek(repeating.current);
      return;
    }
    const target = jumpedTo.current;
    if (target !== null && time < verses[target].startMs) return;
    jumpedTo.current = null;
    setIndex((previous) => currentVerseIndex(verses, time, previous));
    showTime(time);
  }, [seek, showTime, verses]);

  /** Jumps to any point of the chapter, keeping the verse, its translation and repeat in step. */
  const seekTo = useCallback(
    (ms: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      const time = Math.min(Math.max(ms, 0), durationMs);
      audio.currentTime = time / 1000;
      // A verse chosen before must not hold the highlight once the learner moved elsewhere.
      jumpedTo.current = null;
      const at = currentVerseIndex(verses, time);
      if (repeating.current !== null) repeating.current = Math.max(at, 0);
      scrubbed.current = true;
      setIndex(at);
      showTime(time);
    },
    [durationMs, showTime, verses],
  );

  useEffect(() => {
    if (!playing) return;
    let frame = requestAnimationFrame(function loop() {
      tick();
      frame = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, tick]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.defaultPlaybackRate = speed;
    audio.playbackRate = speed;
  }, [speed]);

  // Next.js keeps the page mounted but hidden after navigating: stop the sound then.
  useEffect(() => {
    const audio = audioRef.current;
    return () => audio?.pause();
  }, []);

  useEffect(() => {
    if (index < 0 || !(playing || scrubbed.current)) return;
    scrubbed.current = false;
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    listRef.current?.children[index]?.scrollIntoView({
      block: "center",
      behavior: calm ? "auto" : "smooth",
    });
  }, [index, playing]);

  const togglePlay = useCallback(() => {
    if (audioRef.current?.paused) play();
    else audioRef.current?.pause();
  }, [play]);

  const toggleRepeat = useCallback(() => {
    const on = repeating.current === null;
    repeating.current = on ? Math.max(index, 0) : null;
    setRepeat(on);
  }, [index]);

  const mine = useCallback(
    async (target: number) => {
      const verse = verses[target];
      if (!verse || saving.has(verse.ref)) return;
      if (mined.has(verse.ref)) return setMessage(es.player.addedVerse(verse.n));
      setSaving((refs) => new Set(refs).add(verse.ref));
      setMessage("");
      const result = await mineVerse({ chapterId: chapter.id, verseRef: verse.ref }).catch(
        (): MineResult => ({ ok: false, code: "server_error" }),
      );
      setSaving((refs) => new Set([...refs].filter((ref) => ref !== verse.ref)));
      if (result.ok) {
        setMined((refs) => new Set(refs).add(verse.ref));
        setMessage(es.player.nowAdded(verse.n));
      } else {
        setMessage(es.errors[result.code]);
      }
    },
    [chapter.id, mineVerse, mined, saving, verses],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || controlOwnsKey(event)) return;
      const actions: Record<string, () => void> = {
        " ": togglePlay,
        ArrowLeft: () => goTo(index - 1),
        ArrowRight: () => goTo(index + 1),
        r: toggleRepeat,
        e: () => setShowEn((v) => !v),
        s: () => setShowEs((v) => !v),
        a: () => void mine(index),
      };
      const action = actions[event.key.length === 1 ? event.key.toLowerCase() : event.key];
      // Space activates a focused button, and arrows move between radio options.
      if (!action) return;
      event.preventDefault();
      // Otherwise releasing Space would also press the button clicked before.
      if (event.key === " " && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goTo, index, mine, togglePlay, toggleRepeat]);

  const round =
    "flex size-11 items-center justify-center rounded-full hover:bg-mist aria-pressed:bg-ink aria-pressed:text-paper";
  const pill =
    "min-h-11 rounded-full px-3 text-sm aria-pressed:bg-mist aria-pressed:font-semibold not-aria-pressed:line-through not-aria-pressed:opacity-70";

  return (
    <>
      <audio
        ref={audioRef}
        src={chapter.audio.url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={tick}
        onEnded={() => {
          if (repeating.current !== null) goTo(repeating.current);
        }}
        onLoadedMetadata={(event) => {
          const seconds = event.currentTarget.duration;
          if (Number.isFinite(seconds) && seconds > 0) setDurationMs(Math.round(seconds * 1000));
        }}
        onError={() => setAudioFailed(true)}
      />
      <header className="mx-auto w-full max-w-5xl px-4 pt-8 pb-4 sm:px-6">
        <h1 className="font-reading text-4xl font-semibold text-ink sm:text-5xl">
          {chapter.title}
        </h1>
        <p className="mt-2 text-olive" lang="en">
          {chapter.versionName}
        </p>
        {editHref && (
          <Link href={editHref} className="mt-2 inline-block underline underline-offset-4">
            {es.edit.open}
          </Link>
        )}
        {audioFailed && (
          <p role="alert" className="mt-4 font-semibold">
            {es.player.audioError}
          </p>
        )}
      </header>
      <ol ref={listRef} className="mx-auto w-full max-w-5xl px-1 sm:px-4">
        {verses.map((verse, i) => (
          <VerseItem
            key={verse.ref}
            verse={verse}
            index={i}
            current={i === index}
            mined={mined.has(verse.ref)}
            saving={saving.has(verse.ref)}
            showEn={showEn}
            showEs={showEs}
            onListen={goTo}
            onMine={mine}
          />
        ))}
      </ol>
      <footer className="mx-auto w-full max-w-5xl px-4 pt-10 pb-56 text-sm leading-relaxed text-olive sm:px-6 sm:pb-40">
        {omitted.map((n) => (
          <p key={n}>{es.player.omitted(n)}</p>
        ))}
        <h2 className="font-semibold text-ink">{es.player.sources}</h2>
        {chapter.attributions.map((text) => (
          <p key={text} className="mt-2 max-w-[75ch]">
            {text}
          </p>
        ))}
        <p className="mt-2 max-w-[75ch]">{es.player.aiTranslation}</p>
        <p className="mt-6 hidden max-w-[75ch] sm:block">{es.player.shortcuts}</p>
      </footer>
      <section
        aria-label={es.player.controls}
        className="fixed inset-x-0 bottom-0 lg:left-64 border-t border-ink/15 bg-paper pb-[env(safe-area-inset-bottom)]"
      >
        <p role="status" className="px-4 text-center text-sm font-semibold not-empty:pt-2">
          {message}
        </p>
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 pt-2 text-xs tabular-nums text-olive sm:px-6">
          <span aria-hidden="true">{formatClock(second * 1000)}</span>
          <input
            ref={barRef}
            type="range"
            min={0}
            max={durationMs}
            step="any"
            defaultValue={0}
            aria-label={es.player.position}
            aria-valuetext={es.player.positionText(
              formatClock(second * 1000),
              formatClock(durationMs),
            )}
            onChange={(event) => seekTo(Number(event.currentTarget.value))}
            onKeyDown={(event) => {
              const step = { ArrowLeft: -5000, ArrowDown: -5000, ArrowRight: 5000, ArrowUp: 5000 }[
                event.key
              ];
              // Only a bar reached with the keyboard keeps the arrows; otherwise they change verse.
              if (step === undefined || !controlOwnsKey(event.nativeEvent)) return;
              event.preventDefault();
              event.stopPropagation();
              seekTo(Number(event.currentTarget.value) + step);
            }}
            className="h-2 min-w-0 flex-1 cursor-pointer accent-lamp"
          />
          <span aria-hidden="true">{formatClock(durationMs)}</span>
        </div>
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-5 gap-y-1 px-2 py-2 sm:justify-between sm:px-6">
          <div className="flex items-center gap-1">
            <button
              type="button"
              className={round}
              aria-label={es.player.previous}
              onClick={() => goTo(index - 1)}
            >
              <Icon name="previous" />
            </button>
            <button
              type="button"
              aria-label={playing ? es.player.pause : es.player.play}
              onClick={togglePlay}
              className="flex size-14 items-center justify-center rounded-full bg-lamp text-night hover:brightness-95"
            >
              <Icon name={playing ? "pause" : "play"} />
            </button>
            <button
              type="button"
              className={round}
              aria-label={es.player.next}
              onClick={() => goTo(index + 1)}
            >
              <Icon name="next" />
            </button>
            <button
              type="button"
              className={round}
              aria-label={es.player.repeat}
              aria-pressed={repeat}
              onClick={toggleRepeat}
            >
              <Icon name="repeat" />
            </button>
          </div>
          <SpeedPicker value={speed} onChange={setSpeed} />
          <div className="flex gap-1">
            <button
              type="button"
              className={pill}
              aria-pressed={showEn}
              onClick={() => setShowEn(!showEn)}
            >
              {es.player.english}
            </button>
            <button
              type="button"
              className={pill}
              aria-pressed={showEs}
              onClick={() => setShowEs(!showEs)}
            >
              {es.player.spanish}
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
