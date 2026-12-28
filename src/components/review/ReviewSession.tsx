"use client";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { DEFAULT_SPEED, SpeedPicker, type Speed } from "@/components/player/SpeedPicker";
import { es } from "@/i18n/es";
import { controlOwnsKey, playAudio } from "@/lib/media";
import { formatInterval } from "@/lib/sync";
import type { GradeCardInput, GradeResult, Rating, ReviewCard } from "@/schemas/learning";

type Props = {
  cards: ReviewCard[];
  hasCards: boolean;
  nextReviewMinutes: number | null;
  gradeCard: (input: GradeCardInput) => Promise<GradeResult>;
};
type Support = "none" | "revealed" | "hint";

/** A grade cannot be undone, so ignore clicks meant for the previous card or the reveal button. */
const SETTLE_MS = 400;
const RATINGS: Rating[] = [1, 2, 3, 4];

export function ReviewSession({ cards, hasCards, nextReviewMinutes, gradeCard }: Props) {
  const [queue, setQueue] = useState(cards);
  const [support, setSupport] = useState<Support>("none");
  const [speed, setSpeed] = useState<Speed>(DEFAULT_SPEED);
  const [nextMinutes, setNextMinutes] = useState(nextReviewMinutes);
  const [message, setMessage] = useState("");
  const [audioFailed, setAudioFailed] = useState(false);
  const busy = useRef(false);
  const shownAt = useRef(0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const articleRef = useRef<HTMLElement>(null);
  const closingRef = useRef<HTMLHeadingElement>(null);
  const changedAt = useRef(0);
  const card = queue[0] as ReviewCard | undefined;

  const listen = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !card) return;
    audio.currentTime = card.snapshot.startMs / 1000;
    playAudio(audio, () => setAudioFailed(true)); // if autoplay is blocked, "Escuchar" remains
  }, [card]);

  const stopAtEnd = useCallback(() => {
    const audio = audioRef.current;
    if (audio && card && !audio.paused && audio.currentTime * 1000 >= card.snapshot.endMs)
      audio.pause();
  }, [card]);

  useEffect(() => {
    shownAt.current = Date.now();
    listen();
    const audio = audioRef.current;
    // timeupdate fires about 4 times per second; frames stop the clip before the next verse.
    let frame = requestAnimationFrame(function loop() {
      stopAtEnd();
      frame = requestAnimationFrame(loop);
    });
    return () => {
      cancelAnimationFrame(frame);
      audio?.pause();
    };
  }, [listen, stopAtEnd]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.defaultPlaybackRate = speed;
    audio.playbackRate = speed;
  }, [speed]);

  // Keeps keyboard and screen reader users on the card when it changes or is revealed.
  useLayoutEffect(() => {
    changedAt.current = performance.now();
    (articleRef.current ?? closingRef.current)?.focus({ preventScroll: true });
  }, [card, support]);

  const canGrade = card !== undefined && (card.stage === 1 || support !== "none");

  const grade = useCallback(
    async (rating: Rating) => {
      if (!card || !canGrade || busy.current || (support === "hint" && rating > 2)) return;
      if (performance.now() - changedAt.current < SETTLE_MS) {
        articleRef.current?.focus({ preventScroll: true }); // off the grade button just clicked
        return;
      }
      busy.current = true;
      setMessage("");
      const result = await gradeCard({
        cardId: card.id,
        expectedReps: card.reps,
        rating,
        hintUsed: support === "hint",
        elapsedMs: Math.max(0, Date.now() - shownAt.current),
      }).catch((): GradeResult => ({ ok: false, code: "server_error" }));
      busy.current = false;
      if (!result.ok) setMessage(es.errors[result.code]);
      if (!result.ok && result.code !== "stale_card") return;
      const repeat = result.ok ? result.repeat : null;
      if (result.ok) setNextMinutes(result.nextReviewMinutes);
      setSupport("none");
      setQueue((cards) => {
        const rest = cards.filter((c) => c.id !== card.id);
        return repeat ? [...rest, repeat] : rest;
      });
    },
    [canGrade, card, gradeCard, support],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || controlOwnsKey(event)) return;
      // Releasing Space would press the button clicked before, and a grade cannot be undone.
      if (event.key === " ") {
        event.preventDefault();
        articleRef.current?.focus({ preventScroll: true });
      }
      if (event.repeat) return;
      const rating = RATINGS.find((r) => String(r) === event.key);
      if (rating) void grade(rating);
      else if (event.key === " ") listen();
      else if (event.key === "Enter" && !canGrade) setSupport("revealed");
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canGrade, grade, listen]);

  if (!card) {
    return (
      <div className="mx-auto max-w-xl px-6 py-20">
        <h1
          ref={closingRef}
          tabIndex={-1}
          className="font-reading text-4xl font-semibold outline-none"
        >
          {hasCards ? es.review.done : es.review.emptyTitle}
        </h1>
        {message && (
          <p role="status" className="mt-4">
            {message}
          </p>
        )}
        <p className="mt-4 text-lg text-olive">
          {!hasCards
            ? es.review.empty
            : nextMinutes !== null && es.review.nextReview(formatInterval(nextMinutes))}
        </p>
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
  const showEn = stage < 3 || support !== "none";
  const showEs = stage === 1 || support !== "none";

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-8 sm:px-6">
      <audio
        ref={audioRef}
        src={snapshot.audioUrl}
        preload="metadata"
        onTimeUpdate={stopAtEnd}
        onError={() => setAudioFailed(true)}
      />
      <header className="flex items-baseline justify-between gap-4">
        <h1 className="text-lg font-semibold">{es.review.title}</h1>
        <p className="tabular-nums text-olive">{es.review.remaining(queue.length)}</p>
      </header>
      <p role="status" className="mt-2 font-semibold empty:hidden">
        {message}
      </p>
      {audioFailed && (
        <p role="alert" className="mt-2 font-semibold">
          {es.player.audioError}
        </p>
      )}

      <article
        ref={articleRef}
        tabIndex={-1}
        className="outline-none my-8 flex flex-1 flex-col justify-center rounded-3xl bg-mist px-6 py-10 sm:px-10"
      >
        <p className="text-olive">{snapshot.title}</p>
        {showEn ? (
          <p
            lang="en"
            className="mt-3 font-reading text-[1.625rem] leading-[1.5] sm:text-3xl sm:leading-[1.45]"
          >
            {snapshot.textEn}
          </p>
        ) : (
          <p className="mt-3 text-xl">{es.review.listenOnly}</p>
        )}
        {showEs && (
          <p lang="es" className="mt-5 text-lg leading-relaxed text-olive">
            {snapshot.textEs}
          </p>
        )}
        <p className="mt-8 text-sm text-olive">{es.review.stage[stage]}</p>
      </article>

      <div className="flex flex-wrap items-center justify-center gap-4">
        <button
          type="button"
          onClick={listen}
          className="min-h-14 rounded-full bg-lamp px-8 text-lg font-semibold text-night hover:brightness-95"
        >
          {es.review.listen}
        </button>
        <SpeedPicker value={speed} onChange={setSpeed} />
      </div>

      <div className="mt-8 min-h-36">
        {canGrade ? (
          <fieldset>
            <legend className="mx-auto mb-3 text-center">
              {support === "hint" ? es.review.hintNote : es.review.question}
            </legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {RATINGS.map((rating) => (
                <button
                  key={rating}
                  type="button"
                  disabled={support === "hint" && rating > 2}
                  onClick={() => void grade(rating)}
                  className="min-h-16 rounded-xl border border-ink/30 px-3 hover:bg-mist disabled:opacity-40"
                >
                  <span className="block font-semibold">{es.review.grades[rating]}</span>
                  <span className="block text-sm text-olive">
                    {formatInterval(card.preview[rating])}
                  </span>
                </button>
              ))}
            </div>
          </fieldset>
        ) : (
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => setSupport("revealed")}
              className="min-h-14 rounded-full bg-ink px-7 text-paper"
            >
              {stage === 2 ? es.review.check : es.review.showText}
            </button>
            {stage === 2 && (
              <button
                type="button"
                onClick={() => setSupport("hint")}
                className="min-h-14 rounded-full px-5 underline decoration-ink/30 underline-offset-4"
              >
                {es.review.showTranslation}
              </button>
            )}
          </div>
        )}
      </div>
      <p className="mt-4 hidden text-center text-sm text-olive sm:block">{es.review.shortcuts}</p>
    </div>
  );
}
