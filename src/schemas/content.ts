import { z } from "zod";

export const PhrasePair = z.object({ en: z.string().min(1), es: z.string().min(1) });

export const Provenance = z.object({
  source: z.string(),
  version: z.string(),
  license: z.string(),
  url: z.url(),
  fetchedAt: z.date(),
});

export const Verse = z.object({
  ref: z.string().regex(/^[A-Z0-9]{3}\.\d+\.\d+$/),
  n: z.number().int().positive(),
  textEn: z.string().min(1),
  textEs: z.string().min(1),
  phrasePairs: z.array(PhrasePair).min(1),
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().positive(),
  timingMethod: z.enum(["provider", "forced", "manual"]),
  timingConfidence: z.number().min(0).max(1),
  translation: z.object({
    method: z.enum(["llm", "mt", "manual"]),
    model: z.string(),
    promptVersion: z.string(),
    reviewed: z.boolean(),
  }),
});

export const Version = z.object({
  _id: z.string(),
  name: z.string(),
  language: z.string(),
  license: z.string(),
  attribution: z.string(),
  source: z.url(),
});

export const Chapter = z.object({
  _id: z.string(),
  versionId: z.string(),
  ref: z.string(),
  title: z.string(),
  /** Spanish name of the book, such as "Salmos" for "Salmo 23". */
  bookTitle: z.string().optional(),
  audio: z.object({
    url: z.string().startsWith("/api/audio/"),
    durationMs: z.number().int().positive(),
    narrator: z.string(),
    attribution: z.string(),
    provenance: Provenance,
  }),
  verses: z.array(Verse).min(1),
  provenance: Provenance,
});

export type PhrasePair = z.infer<typeof PhrasePair>;
export type Provenance = z.infer<typeof Provenance>;
export type Verse = z.infer<typeof Verse>;
export type Version = z.infer<typeof Version>;
export type Chapter = z.infer<typeof Chapter>;

export type ReaderVerse = Pick<
  Verse,
  "ref" | "n" | "textEn" | "textEs" | "phrasePairs" | "startMs" | "endMs"
>;

/** What the Reader receives. Plain data, safe to pass to the client. */
export type ChapterView = {
  id: string;
  title: string;
  versionName: string;
  audio: { url: string; durationMs: number };
  attributions: string[];
  verses: ReaderVerse[];
  minedRefs: string[];
};
