import { z } from "zod";
import type { PhrasePair } from "./content";

const Ms = z.number().int().nonnegative();

export const SaveTimingInput = z
  .object({
    chapterId: z.string().min(1).max(40),
    verseRef: z.string().min(1).max(20),
    startMs: Ms,
    endMs: Ms,
    /** The times on the page: an older page must not undo a newer correction. */
    shown: z.object({ startMs: Ms, endMs: Ms }),
  })
  .refine((t) => t.endMs > t.startMs);

/** The Spanish of each phrase, in order. `textEn` is the English reviewed: it must still be there. */
export const SaveTranslationInput = z.object({
  id: z.string().min(1).max(40),
  key: z.string().min(1).max(20),
  textEn: z.string().min(1).max(2000),
  spanish: z.array(z.string().trim().min(1).max(1000)).min(1).max(100),
  /** The Spanish on the page before the change: an older page must not undo a newer correction. */
  shown: z.array(z.string().max(1000)).min(1).max(100),
});

export type SaveTimingInput = z.infer<typeof SaveTimingInput>;
export type SaveTranslationInput = z.infer<typeof SaveTranslationInput>;

/** One verse or lyric line on the correction page. Only verses have times. */
export type EditItem = {
  key: string;
  label: string;
  textEn: string;
  textEs: string;
  phrasePairs: PhrasePair[];
  reviewed: boolean;
  startMs?: number;
  endMs?: number;
};
export type EditView = {
  id: string;
  title: string;
  audio?: { url: string; durationMs: number };
  items: EditItem[];
};
export type CorrectionError =
  | "invalid_input"
  | "verse_not_found"
  | "line_not_found"
  | "bad_times"
  | "stale"
  | "unauthenticated"
  | "forbidden"
  | "server_error";
export type CorrectionResult =
  | { ok: true; items: EditItem[] }
  | { ok: false; code: CorrectionError }
  | { ok: false; code: "broken_rules"; problems: string[] };
