"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/player/icons";
import { es } from "@/i18n/es";
import { controlOwnsKey } from "@/lib/media";
import { type LogListening, useListeningTime } from "@/lib/use-listening-time";
import { currentVerseIndex } from "@/lib/sync";
import { embedProblem, loadYouTubeApi, type YouTubePlayer } from "@/lib/youtube";
import type { SaveOffsetInput, SaveOffsetResult, SongView } from "@/schemas/content";
import type { MineLyricInput, MineResult } from "@/schemas/learning";

type Props = {
  song: SongView;
  saveOffset: (input: SaveOffsetInput) => Promise<SaveOffsetResult>;
  mineLyric: (input: MineLyricInput) => Promise<MineResult>;
  logListening?: LogListening;
  /** Admins only (S-016). */
  editHref?: string;
};

const STEP_MS = 250;
/** For videos that start long before or after the lyrics (S-047). */
const BIG_STEP_MS = 5000;

/** "+0,25 s", "0,00 s", "−0,25 s". */
const formatOffset = (ms: number) =>
  `${ms > 0 ? "+" : ms < 0 ? "−" : ""}${(Math.abs(ms) / 1000).toFixed(2).replace(".", ",")} s`;

export function SongPlayer({ song, saveOffset, mineLyric, logListening, editHref }: Props) {
  const { lines } = song;
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YouTubePlayer | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  /** Read on every frame, so a ref as well as state. */
  const offsetRef = useRef(song.offsetMs);

  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  useListeningTime(playing, logListening);
  const [index, setIndex] = useState(-1);
  const [offset, setOffset] = useState(song.offsetMs);
  const [showEn, setShowEn] = useState(true);
  const [showEs, setShowEs] = useState(true);
  const [problem, setProblem] = useState("");
  const [message, setMessage] = useState("");
  /** Units in the deck: a chorus line shows as added everywhere it repeats. */
  const [mined, setMined] = useState<ReadonlySet<number>>(() => new Set(song.minedUnits));
  const [saving, setSaving] = useState<number | null>(null);
  /** The player answers only after onReady, and never once YouTube reports a problem. */
  const usable = ready && !problem;

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let gone = false;
    // YouTube replaces this element with its iframe: React never manages it.
    const target = document.createElement("div");
    container.replaceChildren(target);
    loadYouTubeApi()
      .then((YT) => {
        if (gone) return;
        player.current = new YT.Player(target, {
          videoId: song.videoId,
          width: "100%",
          height: "100%",
          playerVars: { playsinline: 1, rel: 0, origin: window.location.origin },
          events: {
            onReady: () => setReady(true),
            onStateChange: ({ data }) => setPlaying(data === YT.PlayerState.PLAYING),
            onError: ({ data }) =>
              setProblem(
                embedProblem(data, window.location.hostname) === "use-localhost"
                  ? es.songs.useLocalhost(window.location.port)
                  : es.songs.unavailable,
              ),
          },
        });
      })
      .catch(() => !gone && setProblem(es.songs.scriptFailed));
    // Leaving the page (or Next.js hiding it) stops the video: no hidden playback.
    return () => {
      gone = true;
      player.current?.destroy();
      player.current = null;
      container.replaceChildren();
      setPlaying(false);
    };
  }, [song.videoId]);

  useEffect(() => {
    if (!playing) return;
    let frame = requestAnimationFrame(function loop() {
      const time = (player.current?.getCurrentTime() ?? 0) * 1000 + offsetRef.current;
      setIndex((previous) => currentVerseIndex(lines, time, previous));
      const now = lines[currentVerseIndex(lines, time)];
      const length = now ? Math.max(1, now.endMs - now.startMs) : 1;
      const progress = now ? Math.min(1, Math.max(0, (time - now.startMs) / length)) : 0;
      listRef.current?.style.setProperty("--progress", String(progress));
      frame = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(frame);
  }, [lines, playing]);

  useEffect(() => {
    if (index < 0 || !playing) return;
    const line = listRef.current?.children[index];
    const player = sectionRef.current?.getBoundingClientRect();
    if (!line || !player) return;
    const box = line.getBoundingClientRect();
    // On a phone the sticky player sits above the lyrics: stop the line just under it.
    const coversLyrics = player.left < box.right && player.right > box.left;
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({
      top: window.scrollY + box.top - (coversLyrics ? player.bottom + 8 : 96),
      behavior: calm ? "auto" : "smooth",
    });
  }, [index, playing]);

  const goTo = useCallback(
    (target: number) => {
      const next = Math.min(Math.max(target, 0), lines.length - 1);
      player.current?.seekTo(Math.max(0, lines[next].startMs - offsetRef.current) / 1000, true);
      player.current?.playVideo();
      setIndex(next);
    },
    [lines],
  );

  const togglePlay = useCallback(() => {
    if (playing) player.current?.pauseVideo();
    else player.current?.playVideo();
  }, [playing]);

  const mine = async (target: number) => {
    const line = lines[target];
    if (!line || saving !== null || mined.has(line.unit)) return;
    setSaving(line.unit);
    setMessage("");
    const result = await mineLyric({ songId: song.id, lineIdx: line.idx }).catch(
      (): MineResult => ({ ok: false, code: "server_error" }),
    );
    setSaving(null);
    if (result.ok) setMined((keys) => new Set(keys).add(line.unit));
    setMessage(result.ok ? es.songs.nowAdded(target + 1) : es.errors[result.code]);
  };

  const shift = async (delta: number) => {
    const next = offsetRef.current + delta;
    offsetRef.current = next;
    setOffset(next);
    const result = await saveOffset({ songId: song.id, offsetMs: next }).catch(
      (): SaveOffsetResult => ({ ok: false, code: "server_error" }),
    );
    setMessage(result.ok ? "" : es.errors[result.code]);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || controlOwnsKey(event)) return;
      const actions: Record<string, () => void> = {
        ...(usable && {
          " ": togglePlay,
          ArrowLeft: () => goTo(index - 1),
          ArrowRight: () => goTo(index + 1),
        }),
        e: () => setShowEn((v) => !v),
        s: () => setShowEs((v) => !v),
      };
      const action = actions[event.key.length === 1 ? event.key.toLowerCase() : event.key];
      if (!action) return;
      event.preventDefault();
      if (event.key === " " && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goTo, index, togglePlay, usable]);

  const round =
    "flex size-11 items-center justify-center rounded-full hover:bg-mist disabled:opacity-40";
  const pill =
    "min-h-11 rounded-full px-3 text-sm aria-pressed:bg-mist aria-pressed:font-semibold not-aria-pressed:line-through not-aria-pressed:opacity-70";

  return (
    <div className="mx-auto w-full max-w-6xl lg:grid lg:grid-cols-2 lg:gap-10 lg:px-8 lg:pt-8">
      {/* The video stays on screen and uncovered while the lyrics scroll (YouTube terms). */}
      <section
        ref={sectionRef}
        aria-label={es.songs.controls}
        className="sticky top-[53px] z-[5] border-b border-ink/15 bg-paper lg:top-8 lg:self-start lg:border-0"
      >
        {/* Hidden, not removed: YouTube's iframe lives inside and is destroyed on unmount. */}
        <div
          ref={host}
          data-video
          hidden={Boolean(problem)}
          className="aspect-video min-h-[200px] w-full bg-night lg:overflow-hidden lg:rounded-xl"
        />
        {problem && (
          <p role="alert" className="px-4 pt-3 font-semibold">
            {problem}
          </p>
        )}
        <p className="px-4 pt-2 text-sm text-olive lg:px-0">
          <a
            href={`https://www.youtube.com/watch?v=${song.videoId}`}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-4"
          >
            {es.songs.video(song.videoTitle, song.channelTitle)}
          </a>
        </p>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2 py-2 lg:px-0">
          <div className="flex items-center gap-1">
            <button
              type="button"
              className={round}
              aria-label={es.songs.previous}
              onClick={() => goTo(index - 1)}
              disabled={!usable}
            >
              <Icon name="previous" />
            </button>
            <button
              type="button"
              aria-label={playing ? es.player.pause : es.player.play}
              onClick={togglePlay}
              disabled={!usable}
              className="flex size-12 items-center justify-center rounded-full bg-lamp text-night hover:brightness-95 disabled:opacity-40"
            >
              <Icon name={playing ? "pause" : "play"} />
            </button>
            <button
              type="button"
              className={round}
              aria-label={es.songs.next}
              onClick={() => goTo(index + 1)}
              disabled={!usable}
            >
              <Icon name="next" />
            </button>
          </div>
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
          <div
            role="group"
            aria-label={es.songs.offset}
            className="flex flex-wrap items-center gap-1"
          >
            <span aria-hidden="true" className="pr-1 text-sm text-olive max-[380px]:w-full">
              {es.songs.offset}
            </span>
            <button
              type="button"
              className={`${round} text-sm`}
              aria-label={es.songs.muchLater}
              onClick={() => void shift(-BIG_STEP_MS)}
            >
              −5
            </button>
            <button
              type="button"
              className={round}
              aria-label={es.songs.later}
              onClick={() => void shift(-STEP_MS)}
            >
              −
            </button>
            <span aria-live="polite" className="min-w-[4.5rem] text-center text-sm tabular-nums">
              {formatOffset(offset)}
            </span>
            <button
              type="button"
              className={round}
              aria-label={es.songs.earlier}
              onClick={() => void shift(STEP_MS)}
            >
              +
            </button>
            <button
              type="button"
              className={`${round} text-sm`}
              aria-label={es.songs.muchEarlier}
              onClick={() => void shift(BIG_STEP_MS)}
            >
              +5
            </button>
          </div>
        </div>
        <p role="status" className="px-4 text-sm font-semibold not-empty:pb-2">
          {message}
        </p>
      </section>

      <div className="px-4 pt-6 pb-16 lg:px-0 lg:pt-0">
        <h1 className="font-reading text-3xl font-semibold sm:text-4xl">{song.title}</h1>
        <p className="mt-1 text-olive">{song.artist}</p>
        {editHref && (
          <Link href={editHref} className="mt-2 inline-block underline underline-offset-4">
            {es.edit.open}
          </Link>
        )}
        <ol ref={listRef} className="mt-6">
          {lines.map((line, i) => (
            <li
              key={line.idx}
              data-line={line.idx}
              aria-current={i === index ? "true" : undefined}
              className="verse grid grid-cols-[2.75rem_1fr] gap-x-2 rounded-lg py-3 pr-3"
            >
              <button
                type="button"
                aria-label={es.songs.listenTo(i + 1)}
                onClick={() => goTo(i)}
                disabled={!usable}
                className="flex size-11 items-center justify-center justify-self-center rounded-full text-olive hover:bg-mist"
              >
                <Icon name="play" />
              </button>
              <div className="min-w-0 pt-1.5">
                {showEn && (
                  <p lang="en" className="font-reading text-xl leading-snug text-ink">
                    {line.textEn}
                  </p>
                )}
                {showEs && <p className="mt-1 leading-snug text-olive">{line.textEs}</p>}
                {!showEn && !showEs && <p className="text-olive">{es.player.hiddenText}</p>}
                {/* The same button in both states, so keyboard focus is not lost after adding. */}
                <button
                  type="button"
                  aria-label={
                    mined.has(line.unit) ? es.songs.addedLine(i + 1) : es.songs.addLine(i + 1)
                  }
                  aria-disabled={mined.has(line.unit) || saving === line.unit}
                  onClick={() => void mine(i)}
                  className="min-h-11 text-sm underline decoration-ink/30 underline-offset-4 hover:decoration-ink aria-disabled:cursor-default aria-disabled:font-semibold aria-disabled:text-olive aria-disabled:no-underline"
                >
                  {mined.has(line.unit) ? es.player.added : es.player.add}
                </button>
              </div>
            </li>
          ))}
        </ol>
        <footer className="mt-10 space-y-2 text-sm leading-relaxed text-olive">
          <p>{es.songs.lyricsSource}</p>
          <p>{es.songs.translationNote}</p>
          <p className="hidden sm:block">{es.songs.shortcuts}</p>
        </footer>
      </div>
    </div>
  );
}
