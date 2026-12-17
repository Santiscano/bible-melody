import "server-only";
import { createEmptyCard, fsrs, type Card } from "ts-fsrs";
import type {
  FsrsState,
  LearningConfig,
  Rating,
  ReviewLogDoc,
  Srs,
  Stage,
} from "@/schemas/learning";

type Ladder = Pick<Srs, "stage" | "lastRatings" | "consecutiveAgain">;

export function newSrs(now: Date): Srs {
  return {
    stage: 1,
    ...fromCard(createEmptyCard(now)),
    consecutiveAgain: 0,
    lastRatings: [],
    mastered: false,
  };
}

/** Ladder rules of docs/learning-method.md. A review promotes or demotes, never both. */
export function nextStage(
  before: Ladder,
  rating: Rating,
  stabilityDays: number,
  cfg: LearningConfig,
): Ladder & { mastered: boolean } {
  const lastRatings = [...before.lastRatings, rating].slice(-3);
  const recent = lastRatings.slice(-cfg.promoteRequiredRecentGood);
  const threshold =
    before.stage === 1 ? cfg.promote1to2MinStabilityDays : cfg.promote2to3MinStabilityDays;

  let stage: Stage = before.stage;
  let consecutiveAgain = rating === 1 ? before.consecutiveAgain + 1 : 0;
  if (consecutiveAgain >= cfg.demoteConsecutiveAgain && stage > 1) {
    stage = (stage - 1) as Stage;
    consecutiveAgain = 0;
  } else if (
    stage < 3 &&
    recent.length >= cfg.promoteRequiredRecentGood &&
    recent.every((r) => r >= 3) &&
    stabilityDays >= threshold
  ) {
    stage = (stage + 1) as Stage;
  }
  return {
    stage,
    lastRatings,
    consecutiveAgain,
    mastered: stage === 3 && stabilityDays >= cfg.masteredMinStabilityDays,
  };
}

export function reviewCard(
  srs: Srs,
  rating: Rating,
  hintUsed: boolean,
  now: Date,
  cfg: LearningConfig,
): { srs: Srs; log: Pick<ReviewLogDoc, "rating" | "stageAtReview" | "hintUsed" | "wasNew"> } {
  const effective = hintUsed ? (Math.min(rating, 2) as Rating) : rating;
  const next = fromCard(scheduler(cfg).next(toCard(srs), now, effective).card);
  return {
    srs: { ...next, ...nextStage(srs, effective, next.fsrs.stability, cfg) },
    log: {
      rating: effective,
      stageAtReview: srs.stage,
      hintUsed,
      wasNew: srs.fsrs.reps === 0,
    },
  };
}

/** Minutes until the next review for each possible rating. */
export function previewMinutes(srs: Srs, now: Date, cfg: LearningConfig): Record<Rating, number> {
  const minutes = (rating: Rating) => {
    const { dueAt } = reviewCard(srs, rating, false, now, cfg).srs;
    return Math.max(1, Math.round((dueAt.getTime() - now.getTime()) / 60_000));
  };
  return { 1: minutes(1), 2: minutes(2), 3: minutes(3), 4: minutes(4) };
}

const scheduler = (cfg: LearningConfig) => fsrs({ request_retention: cfg.desiredRetention });

function toCard({ fsrs: s, dueAt }: Srs): Card {
  return {
    due: dueAt,
    stability: s.stability,
    difficulty: s.difficulty,
    scheduled_days: s.scheduledDays,
    learning_steps: s.learningSteps,
    reps: s.reps,
    lapses: s.lapses,
    state: s.state,
    last_review: s.lastReviewAt ?? undefined,
  };
}

function fromCard(c: Card): { fsrs: FsrsState; dueAt: Date } {
  return {
    dueAt: c.due,
    fsrs: {
      stability: c.stability,
      difficulty: c.difficulty,
      scheduledDays: c.scheduled_days,
      learningSteps: c.learning_steps,
      reps: c.reps,
      lapses: c.lapses,
      state: c.state,
      lastReviewAt: c.last_review ?? null,
    },
  };
}
