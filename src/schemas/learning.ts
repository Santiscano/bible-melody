import { z } from "zod";
import { PastedLyrics, PhrasePair } from "./content";

export const Stage = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export const Rating = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);

/** Our own copy of the FSRS card, so stored documents do not depend on the library's field names. */
export const FsrsState = z.object({
  stability: z.number(),
  difficulty: z.number(),
  scheduledDays: z.number(),
  learningSteps: z.number(),
  reps: z.number().int(),
  lapses: z.number().int(),
  state: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  lastReviewAt: z.date().nullable(),
});

export const Srs = z.object({
  stage: Stage,
  fsrs: FsrsState,
  dueAt: z.date(),
  consecutiveAgain: z.number().int(),
  lastRatings: z.array(Rating).max(3),
  mastered: z.boolean(),
});

export const CardDoc = z.object({
  userId: z.string(),
  kind: z.enum(["verse", "lyric"]),
  /**
   * Where the card comes from; unique per user. A lyric card uses `YT:<video id>` and
   * `<video id>.<first line idx>`, so one unique index covers both kinds (ADR-0015).
   */
  sourceRef: z.object({ chapterId: z.string(), verseRef: z.string() }),
  snapshot: z.object({
    title: z.string(),
    textEn: z.string(),
    textEs: z.string(),
    phrasePairs: z.array(PhrasePair),
    startMs: z.number().int(),
    endMs: z.number().int(),
    /** Verse cards. */
    audioUrl: z.string().optional(),
    /** Lyric cards: the video to play and what its attribution needs. Times are lyric times. */
    video: z
      .object({ videoId: z.string(), title: z.string(), channelTitle: z.string() })
      .optional(),
    lyrics: z
      .discriminatedUnion("source", [
        z.object({ source: z.literal("lrclib"), lrclibId: z.number().int(), fetchedAt: z.date() }),
        PastedLyrics,
      ])
      .optional(),
  }),
  srs: Srs,
  createdAt: z.date(),
  suspended: z.boolean(),
});

export const ReviewLogDoc = z.object({
  cardId: z.string(),
  userId: z.string(),
  reviewedAt: z.date(),
  rating: Rating,
  stageAtReview: Stage,
  hintUsed: z.boolean(),
  wasNew: z.boolean(),
  elapsedMs: z.number().int().nonnegative(),
});

export const LearningConfig = z.object({
  promote1to2MinStabilityDays: z.number().positive().default(7),
  promote2to3MinStabilityDays: z.number().positive().default(21),
  promoteRequiredRecentGood: z.number().int().positive().max(3).default(2),
  demoteConsecutiveAgain: z.number().int().positive().default(2),
  masteredMinStabilityDays: z.number().positive().default(60),
  newPerDay: z.number().int().nonnegative().default(10),
  maxReviewsPerDay: z.number().int().nonnegative().default(100),
  desiredRetention: z.number().min(0.7).max(0.99).default(0.9),
});

export const MineVerseInput = z.object({
  chapterId: z.string().regex(/^[A-Z0-9]+:[A-Z0-9]{3}\.\d+$/),
  verseRef: z.string().regex(/^[A-Z0-9]{3}\.\d+\.\d+$/),
});

export const MineLyricInput = z.object({
  songId: z.string().regex(/^[\w-]{11}$/),
  lineIdx: z.number().int().nonnegative(),
});

export const GradeCardInput = z.object({
  cardId: z.string().regex(/^[a-f0-9]{24}$/),
  /** Reviews the client had seen. Rejects a second grade sent from a stale screen. */
  expectedReps: z.number().int().nonnegative(),
  rating: Rating,
  hintUsed: z.boolean(),
  elapsedMs: z.number().int().nonnegative().max(86_400_000),
});

/** Sound just played, in ms. The page sends about every half minute; a day is the most possible. */
/** The client sends every half minute; more than this is not one stretch of listening. */
export const LogListeningInput = z.number().int().positive().max(300_000);

/** `listening_days` (S-017): one document per user and day, `_id` = `<user>:<YYYY-MM-DD>`. */
export const ListeningDay = z.object({
  _id: z.string(),
  userId: z.string(),
  day: z.string(),
  ms: z.number().int(),
});
export type ListeningDay = z.infer<typeof ListeningDay>;

/** What the progress page receives. */
export type ProgressView = {
  /** Cards per stage; mastered ones are counted apart, not in stage 3. */
  stages: Record<Stage, number>;
  mastered: number;
  cards: number;
  streakDays: number;
  minutesTotal: number;
  /** The last 14 days, oldest first, today last. */
  days: { day: string; minutes: number }[];
};

export type Stage = z.infer<typeof Stage>;
export type Rating = z.infer<typeof Rating>;
export type FsrsState = z.infer<typeof FsrsState>;
export type Srs = z.infer<typeof Srs>;
export type CardDoc = z.infer<typeof CardDoc>;
export type ReviewLogDoc = z.infer<typeof ReviewLogDoc>;
export type LearningConfig = z.infer<typeof LearningConfig>;
export type MineVerseInput = z.infer<typeof MineVerseInput>;
export type MineLyricInput = z.infer<typeof MineLyricInput>;
export type GradeCardInput = z.infer<typeof GradeCardInput>;

/** What the review screen receives. Plain data, safe to pass to the client. */
export type ReviewCard = {
  id: string;
  verseRef: string;
  reps: number;
  stage: Stage;
  snapshot: CardDoc["snapshot"];
  /** Lyric cards: the song's current offset, added to the video time (it can change after mining). */
  offsetMs?: number;
  /** Next interval in minutes for each rating, shown on the grade buttons. */
  preview: Record<Rating, number>;
};

/** A card in the listening drill: nothing to grade (S-010). */
export type DrillCard = Omit<ReviewCard, "preview" | "reps" | "verseRef">;

export type MineResult =
  | { ok: true; created: boolean }
  | {
      ok: false;
      code:
        "invalid_input" | "verse_not_found" | "line_not_found" | "unauthenticated" | "server_error";
    };

export type GradeResult =
  /** `repeat` is set when the card is due again within the same session. */
  | { ok: true; repeat: ReviewCard | null; nextReviewMinutes: number | null }
  | { ok: false; code: "invalid_input" | "stale_card" | "unauthenticated" | "server_error" };
