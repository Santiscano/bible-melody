"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ClipPlayer, type ClipHandle } from "@/components/player/ClipPlayer";
import { Icon } from "@/components/player/icons";
import { DEFAULT_SPEED, SpeedPicker, type Speed } from "@/components/player/SpeedPicker";
import { es } from "@/i18n/es";
import { controlOwnsKey } from "@/lib/media";
import { type LogListening, useListeningTime } from "@/lib/use-listening-time";
import type { DrillCard } from "@/schemas/learning";

/** Silence after each clip: time to repeat the sentence aloud (shadowing). */
const PAUSE_MS = 2000;

/**
 * Listening without grading (S-010): one clip after another, each shown as its stage says. It
 * starts with a click, plays the list once and never writes to the deck.
 */
export function ListeningDrill({
  cards,
  logListening,
}: {
  cards: DrillCard[];
  logListening?: LogListening;
}) {
  const [index, setIndex] = useState(0);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [speed, setSpeed] = useState<Speed>(DEFAULT_SPEED);
  const [problem, setProblem] = useState("");
  const [playing, setPlaying] = useState(false);
  useListeningTime(playing, logListening);
  const clip = useRef<ClipHandle>(null);
  const gap = useRef<ReturnType<typeof setTimeout>>(undefined);
  const card = cards[index] as DrillCard | undefined;

  useEffect(() => {
    if (running) clip.current?.listen();
    return () => clearTimeout(gap.current);
  }, [index, running]);

  const stop = useCallback(() => {
    clearTimeout(gap.current);
    clip.current?.pause();
    setRunning(false);
  }, []);

  const goTo = useCallback(
    (target: number) => {
      clearTimeout(gap.current);
      setProblem("");
      setFinished(false);
      if (target < cards.length) {
        const next = Math.max(0, target);
        // Back from the first sentence: the index does not change, so play it again here.
        if (next === index && running) clip.current?.listen();
        return setIndex(next);
      }
      clip.current?.pause();
      setRunning(false);
      setFinished(true);
    },
    [cards.length, index, running],
  );

  const toggle = useCallback(() => {
    if (running) return stop();
    if (finished) {
      setFinished(false);
      setIndex(0);
    }
    setRunning(true);
  }, [finished, running, stop]);

  // Nobody is listening to a hidden tab: stop instead of going through the whole list.
  useEffect(() => {
    const onHide = () => document.hidden && cards[index]?.snapshot.video && stop();
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [cards, index, stop]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || controlOwnsKey(event)) return;
      const action = {
        " ": toggle,
        ArrowLeft: () => goTo(index - 1),
        ArrowRight: () => goTo(index + 1),
      }[event.key];
      if (!action || !cards.length) return;
      event.preventDefault();
      // Otherwise releasing Space would also press the button clicked before.
      if (event.key === " " && document.activeElement instanceof HTMLElement)
        document.activeElement.blur();
      if (!event.repeat) action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cards.length, goTo, index, toggle]);

  if (!card) {
    return (
      <div className="mx-auto max-w-xl px-6 py-20">
        <h1 className="font-reading text-4xl font-semibold">{es.review.emptyTitle}</h1>
        <p className="mt-4 text-lg text-olive">{es.review.empty}</p>
        <Link
          href="/"
          className="mt-8 inline-flex min-h-12 items-center rounded-full bg-ink px-6 text-paper"
        >
          {es.review.goRead}
        </Link>
      </div>
    );
  }

  const { snapshot, stage } = card;
  const round = "flex size-12 items-center justify-center rounded-full hover:bg-mist";
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-8 sm:px-6">
      <header className="flex items-baseline justify-between gap-4">
        <h1 className="text-lg font-semibold">{es.drill.title}</h1>
        <p className="tabular-nums text-olive">{es.drill.position(index + 1, cards.length)}</p>
      </header>
      <p className="mt-2 text-olive">{es.drill.intro}</p>
      {problem && (
        <p role="alert" className="mt-2 font-semibold">
          {problem}
        </p>
      )}
      <ClipPlayer
        ref={clip}
        card={card}
        speed={speed}
        onPlaying={setPlaying}
        onStopped={stop}
        onProblem={(message) => {
          setProblem(message);
          setRunning(false);
        }}
        onEnd={() => {
          clearTimeout(gap.current);
          if (running) gap.current = setTimeout(() => goTo(index + 1), PAUSE_MS);
        }}
      />

      <article className="my-8 flex flex-1 flex-col justify-center rounded-3xl bg-mist px-6 py-10 sm:px-10">
        <p className="text-olive">{snapshot.title}</p>
        {stage < 3 ? (
          <p
            lang="en"
            className="mt-3 whitespace-pre-line font-reading text-[1.625rem] leading-[1.5] sm:text-3xl sm:leading-[1.45]"
          >
            {snapshot.textEn}
          </p>
        ) : (
          <p className="mt-3 text-xl">{es.drill.earOnly}</p>
        )}
        {stage === 1 && (
          <p lang="es" className="mt-5 whitespace-pre-line text-lg leading-relaxed text-olive">
            {snapshot.textEs}
          </p>
        )}
        {stage === 1 && snapshot.video && (
          <p className="mt-3 text-sm text-olive">{es.songs.translationNote}</p>
        )}
        <p className="mt-8 text-sm text-olive">{es.review.stage[stage]}</p>
      </article>

      <p role="status" className="text-center font-semibold not-empty:mb-4">
        {finished && es.drill.done}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-4">
        <button
          type="button"
          className={round}
          aria-label={es.drill.previous}
          onClick={() => goTo(index - 1)}
        >
          <Icon name="previous" />
        </button>
        <button
          type="button"
          onClick={toggle}
          className="min-h-14 rounded-full bg-lamp px-8 text-lg font-semibold text-night hover:brightness-95"
        >
          {running ? es.drill.stop : finished ? es.drill.again : es.drill.start}
        </button>
        <button
          type="button"
          className={round}
          aria-label={es.drill.next}
          onClick={() => goTo(index + 1)}
        >
          <Icon name="next" />
        </button>
        <SpeedPicker value={speed} onChange={setSpeed} />
      </div>
      <p className="mt-6 hidden text-center text-sm text-olive sm:block">{es.drill.shortcuts}</p>
    </div>
  );
}
