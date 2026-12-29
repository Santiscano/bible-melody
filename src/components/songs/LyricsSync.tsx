"use client";
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { Icon } from "@/components/player/icons";
import { es } from "@/i18n/es";
import { controlOwnsKey } from "@/lib/media";
import { currentVerseIndex, formatClock } from "@/lib/sync";
import { redoFrom, rewindTo, tap, timedLines } from "@/lib/tap-sync";
import { playerProblemText, scrollBelowPlayer, useYouTubePlayer } from "@/lib/use-youtube-player";

export type LyricsSyncHandle = { pause: () => void };
type Props = {
  ref: Ref<LyricsSyncHandle>;
  videoId: string;
  lines: string[];
  /** Start time of the first `starts.length` lines. */
  starts: number[];
  /** From an earlier player of the same video; 0 = not known. */
  knownDurationMs: number;
  busy: boolean;
  notice?: ReactNode;
  onStarts: (starts: number[], durationMs: number) => void;
  onEdit: () => void;
  onSave: (durationMs: number) => void;
};

/** The video, the tap button and the lines. The preview is this screen played from the start. */
export function LyricsSync(props: Props) {
  const { videoId, lines, starts, knownDurationMs, busy, notice, onStarts } = props;
  const { hostRef, playerRef, ready, playing, problem } = useYouTubePlayer(videoId);
  const sectionRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const [index, setIndex] = useState(-1);
  const [playFirst, setPlayFirst] = useState(false);
  const usable = ready && !problem;
  const done = starts.length >= lines.length;
  /** YouTube answers 0 until it has loaded the video, usually once it plays. */
  const durationMs = () =>
    Math.round((playerRef.current?.getDuration() ?? 0) * 1000) || knownDurationMs;

  // Methods of the player exist only once it is ready.
  const pause = () => playerRef.current?.pauseVideo?.();
  useImperativeHandle(props.ref, () => ({ pause }));

  const togglePlay = () => {
    if (playing) pause();
    else playerRef.current?.playVideo();
  };
  const tapNow = () => {
    const player = playerRef.current;
    if (!usable || !player) return;
    const duration = durationMs();
    setPlayFirst(!duration);
    const next = tap(starts, lines.length, player.getCurrentTime() * 1000, duration);
    if (next !== starts) onStarts(next, duration);
  };
  const redo = (from: number) => {
    playerRef.current?.seekTo(rewindTo(starts[from]) / 1000, true);
    onStarts(redoFrom(starts, from), durationMs());
    // The button that was pressed is gone or disabled: keep the focus on this screen.
    sectionRef.current?.focus({ preventScroll: true });
  };
  const preview = () => {
    setIndex(-1);
    playerRef.current?.seekTo(0, true);
    playerRef.current?.playVideo();
  };

  // The page keeps the scroll of the long form before this screen. Start at the top or, when the
  // line to tap does not fit there (a phone), with that line just under the video.
  const openAtNextLine = useEffectEvent(() => {
    const section = sectionRef.current;
    if (!section) return;
    section.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
    const line = listRef.current?.children[Math.min(starts.length, lines.length - 1)];
    if (line && line.getBoundingClientRect().bottom > window.innerHeight)
      scrollBelowPlayer(line, section);
  });
  useEffect(() => openAtNextLine(), []);

  // Keys pressed inside the YouTube frame never reach this page: take the focus back on play.
  useEffect(() => {
    if (playing && hostRef.current?.contains(document.activeElement))
      sectionRef.current?.focus({ preventScroll: true });
  }, [playing, hostRef]);

  // Licensing P10: no playback that cannot be seen.
  useEffect(() => {
    const stop = () => playerRef.current?.pauseVideo?.();
    const onHide = () => document.hidden && stop();
    document.addEventListener("visibilitychange", onHide);
    const watcher =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (entries) => !entries[entries.length - 1].isIntersecting && stop(),
          );
    if (hostRef.current) watcher?.observe(hostRef.current);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      watcher?.disconnect();
    };
  }, [hostRef, playerRef]);

  useEffect(() => {
    if (!playing) return;
    let frame = requestAnimationFrame(function loop() {
      const player = playerRef.current;
      const time = (player?.getCurrentTime() ?? 0) * 1000;
      const timed = timedLines(
        lines,
        starts,
        (player?.getDuration() ?? 0) * 1000 || knownDurationMs,
      );
      setIndex((previous) => currentVerseIndex(timed, time, previous));
      const now = timed[currentVerseIndex(timed, time)];
      const length = now ? Math.max(1, now.endMs - now.startMs) : 1;
      const progress = now ? Math.min(1, Math.max(0, (time - now.startMs) / length)) : 0;
      listRef.current?.style.setProperty("--progress", String(progress));
      frame = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(frame);
  }, [lines, starts, knownDurationMs, playing, playerRef]);

  useEffect(() => {
    if (index < 0 || !playing) return;
    const line = listRef.current?.children[index];
    if (line && sectionRef.current) scrollBelowPlayer(line, sectionRef.current);
  }, [index, playing]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || controlOwnsKey(event)) return;
      const key = event.key.toLowerCase();
      if (!usable || (key !== "t" && key !== " ")) return;
      event.preventDefault();
      // A held key is one press.
      if (event.repeat) return;
      if (key === "t") return tapNow();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      togglePlay();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const secondary =
    "min-h-11 rounded-full border border-ink/30 px-4 text-sm font-semibold hover:bg-mist disabled:opacity-40";

  return (
    <div className="mx-auto w-full max-w-6xl lg:grid lg:grid-cols-2 lg:gap-10 lg:px-8 lg:pt-8">
      {/* The video stays on screen and uncovered; every control is outside it (YouTube terms). */}
      <section
        ref={sectionRef}
        tabIndex={-1}
        aria-label={es.paste.syncTitle}
        className="sticky top-[53px] z-[5] border-b border-ink/15 bg-paper lg:top-8 lg:self-start lg:border-0"
      >
        <div
          ref={hostRef}
          data-video
          hidden={Boolean(problem)}
          className="aspect-video min-h-[200px] w-full bg-night lg:overflow-hidden lg:rounded-xl"
        />
        {problem && (
          <p role="alert" className="px-4 pt-3 font-semibold">
            {playerProblemText(problem, es.paste.videoUnavailable)}
          </p>
        )}
        <div className="space-y-2 px-4 py-2 lg:px-0">
          <button
            type="button"
            onClick={tapNow}
            // Browsers click again and again while Enter is held.
            onKeyDown={(event) => event.repeat && event.key === "Enter" && event.preventDefault()}
            disabled={!usable || done}
            aria-keyshortcuts="T"
            className="min-h-12 w-full rounded-full bg-lamp px-6 text-lg font-semibold text-night hover:brightness-95 disabled:opacity-40"
          >
            {done ? es.paste.tapDone : es.paste.tap(starts.length + 1)}
          </button>
          <p role="status" className="text-sm font-semibold empty:hidden">
            {playFirst ? es.paste.playFirst : ""}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-label={playing ? es.player.pause : es.player.play}
              onClick={togglePlay}
              disabled={!usable}
              className="flex size-11 items-center justify-center rounded-full hover:bg-mist disabled:opacity-40"
            >
              <Icon name={playing ? "pause" : "play"} />
            </button>
            <button
              type="button"
              className={secondary}
              onClick={() => redo(starts.length - 1)}
              disabled={!usable || starts.length === 0}
            >
              {es.paste.undo}
            </button>
            <button type="button" className={secondary} onClick={preview} disabled={!usable}>
              {es.paste.preview}
            </button>
          </div>
        </div>
      </section>

      <div className="px-4 pt-4 pb-16 lg:px-0 lg:pt-0">
        <h1 className="font-reading text-2xl font-semibold sm:text-3xl">{es.paste.syncTitle}</h1>
        <p className="mt-1 text-olive">{es.paste.syncHelp}</p>
        <p className="mt-1 text-sm text-olive">{es.paste.videoKeys}</p>
        <ol ref={listRef} className="mt-4">
          {lines.map((line, i) => {
            const timed = i < starts.length;
            const next = i === starts.length;
            return (
              <li
                key={i}
                data-line={i}
                data-state={timed ? "timed" : next ? "next" : "pending"}
                aria-current={timed && i === index ? "true" : undefined}
                className="verse rounded-lg border-2 border-transparent px-3 py-2 data-[state=next]:border-ink/50"
              >
                <p lang="en" className="font-reading text-xl leading-snug break-words text-ink">
                  {line}
                </p>
                <div className="flex flex-wrap items-center gap-x-3 text-sm text-olive">
                  <span className="tabular-nums">
                    {timed
                      ? es.paste.timedAt(formatClock(starts[i]))
                      : next
                        ? es.paste.nextLine
                        : ""}
                  </span>
                  {timed && (
                    <button
                      type="button"
                      onClick={() => redo(i)}
                      disabled={!usable}
                      className="min-h-11 underline decoration-ink/30 underline-offset-4 hover:decoration-ink"
                    >
                      {es.paste.redo(i + 1)}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        <p role="status" className="mt-3 text-sm font-semibold">
          {done ? es.paste.allTimed : ""}
        </p>
        <div className="mt-3 space-y-3">
          {notice}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => props.onSave(durationMs())}
              disabled={!usable || busy}
              className="min-h-12 rounded-full bg-lamp px-6 text-lg font-semibold text-night hover:brightness-95 disabled:opacity-40"
            >
              {es.paste.save}
            </button>
            <button type="button" className={secondary} onClick={props.onEdit} disabled={busy}>
              {es.paste.edit}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
