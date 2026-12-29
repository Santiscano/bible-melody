import { z } from "zod";
import { parseLrclibId } from "../lib/lrclib";
import { lyricLines } from "../lib/tap-sync";
import { parseYouTubeId } from "../lib/youtube";
import { PastedOrigin, PhrasePair } from "./content";

/** A song's Spanish lines: `translation.json` (in-session) or what Gemini returned (S-035). */
export const SongTranslation = z.object({
  method: z.enum(["llm", "mt", "manual"]),
  model: z.string().min(1),
  promptVersion: z.string().min(1),
  producer: z.enum(["session", "gemini"]).default("session"),
  translatedAt: z.coerce.date().optional(),
  verses: z.array(
    z.object({ ref: z.string(), textEs: z.string(), phrasePairs: z.array(PhrasePair) }),
  ),
});
export type SongTranslation = z.infer<typeof SongTranslation>;

/** What `song-ingest` writes to `source.json` and the API keeps while a song waits for Spanish. */
export const SongSource = z
  .object({
    videoId: z.string(),
    videoUrl: z.url(),
    videoTitle: z.string(),
    channelTitle: z.string(),
    fetchedAt: z.coerce.date(),
    lrclib: z
      .object({
        id: z.number(),
        url: z.url(),
        artistName: z.string(),
        trackName: z.string(),
        duration: z.number(),
        /** Set when the entry was chosen by title and artist (S-036). Absent = asked for by id. */
        foundBy: z.literal("search").optional(),
      })
      .optional(),
    /** Lyrics pasted by the admin (S-046), in place of `lrclib`. */
    pasted: PastedOrigin.optional(),
    lines: z.array(
      z.object({ idx: z.number(), startMs: z.number(), endMs: z.number(), textEn: z.string() }),
    ),
    // Written only by `song-pull` (S-034 T4), from the owner's request.
    title: z.string().optional(),
    artist: z.string().optional(),
    offsetMs: z.number().optional(),
  })
  .refine((s) => (s.lrclib === undefined) !== (s.pasted === undefined), {
    message: "A source has exactly one lyrics origin",
  });
export type SongSource = z.infer<typeof SongSource>;

export const SongFailureReason = z.enum([
  "lyricsNotFound",
  "lyricsAmbiguous",
  "lyricsUnavailable",
  "videoUnavailable",
  "interrupted",
  "internalError",
]);
export type SongFailureReason = z.infer<typeof SongFailureReason>;

export const SongIngestionStatus = z.enum([
  "ingested",
  "pendingTranslation",
  "failed",
  "published",
]);
export type SongIngestionStatus = z.infer<typeof SongIngestionStatus>;

/** Why the automatic translation left a song waiting for the in-session procedure (S-035). */
export const SongTranslationReason = z.enum([
  "translationInvalid",
  "translatorQuotaExceeded",
  "translatorUnavailable",
  "translatorDailyCapReached",
  "translationInterrupted",
]);
export type SongTranslationReason = z.infer<typeof SongTranslationReason>;

/** The automatic attempt of a waiting song: state and reason code only, never any text. */
export const IngestionTranslation = z.object({
  state: z.enum(["running", "failed"]),
  /** +1 per claim; a worker writes only while it is still this attempt and `running`. */
  attempt: z.number().int().positive(),
  reason: SongTranslationReason.optional(),
  startedAt: z.date(),
  updatedAt: z.date(),
});
export type IngestionTranslation = z.infer<typeof IngestionTranslation>;

export const VideoId = z.string().regex(/^[\w-]{11}$/);
/** Any whole number of ms, as in `SaveOffsetInput` (S-047). */
const OffsetMs = z.number().int();

/**
 * `POST /api/songs`. Field names in errors are the only thing the API answers back about it.
 * Without `lrclibId` the lyrics are searched, which needs both `title` and `artist` (S-036).
 */
export const AddSongInput = z
  .strictObject({
    youtubeUrl: z.string().refine((link) => parseYouTubeId(link) !== null),
    lrclibId: z
      .union([
        z.number().int().positive(),
        z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().positive()),
      ])
      .optional(),
    title: z.string().trim().min(1).max(200).optional(),
    artist: z.string().trim().min(1).max(200).optional(),
    offsetMs: OffsetMs.optional(),
  })
  .superRefine((input, ctx) => {
    if (input.lrclibId !== undefined || (input.title && input.artist)) return;
    for (const field of ["lrclibId", "title", "artist"] as const)
      if (input[field] === undefined)
        ctx.addIssue({ code: "custom", path: [field], message: "required" });
  });
export type AddSongInput = z.infer<typeof AddSongInput>;

/** A song that is not published yet (or failed). Published songs live in `songs`. */
export const SongIngestion = z.object({
  _id: VideoId,
  status: SongIngestionStatus,
  reason: SongFailureReason.optional(),
  /** Only with `lyricsAmbiguous`: the LRCLIB ids to choose from. Never any text. */
  candidateIds: z.array(z.number().int()).optional(),
  attempt: z.number().int().positive(),
  request: z.object({
    lrclibId: z.number().int().positive().optional(),
    title: z.string().optional(),
    artist: z.string().optional(),
    offsetMs: OffsetMs.optional(),
  }),
  title: z.string().optional(),
  artist: z.string().optional(),
  offsetMs: OffsetMs,
  lineCount: z.number().int().optional(),
  /** Only while `pendingTranslation`; removed when the song is published. */
  source: SongSource.optional(),
  /** Only while `pendingTranslation` and after an automatic attempt; removed when published. */
  translation: IngestionTranslation.optional(),
  startedAt: z.date(),
  updatedAt: z.date(),
});
export type SongIngestion = z.infer<typeof SongIngestion>;

/** `GET /api/songs/[id]`: ids, state, counts and reason codes only. Never lyrics. */
export const SongStatusAnswer = z.object({
  songId: VideoId,
  status: SongIngestionStatus,
  lineCount: z.number().int().optional(),
  reason: z.union([SongFailureReason, SongTranslationReason]).optional(),
  /** Only with `lyricsAmbiguous`: send the request again with one of these as `lrclibId`. */
  candidateIds: z.array(z.number().int()).optional(),
  /** An automatic translation is running for this song. */
  translating: z.literal(true).optional(),
  /** ISO instant; only with a reason of the translator that can be tried again. */
  retryAfter: z.string().optional(),
});
export type SongStatusAnswer = z.infer<typeof SongStatusAnswer>;

/**
 * `translator_usage` (S-035): the Gemini free-tier bookkeeping. `gemini:day:<Pacific date>` counts
 * calls; `gemini:notBefore` is the global instant before which no call may leave the server.
 */
export const TranslatorUsage = z.object({
  _id: z.string(),
  calls: z.number().int().optional(),
  until: z.date().optional(),
  /** Why nothing may leave before `until` (S-039). Absent = the quota, as before. */
  reason: z.enum(["translatorQuotaExceeded", "translatorUnavailable"]).optional(),
});
export type TranslatorUsage = z.infer<typeof TranslatorUsage>;

/**
 * Shared LRCLIB wait (S-037, ADR-0012): one document `{ _id: "lrclib:notBefore", until }`, the
 * instant before which no process may call LRCLIB. Holds nothing but the time.
 */
export const RateLimit = z.object({ _id: z.string(), until: z.date() });
export type RateLimit = z.infer<typeof RateLimit>;

/** The fields of the browser form (S-038); the names the owner sees an error on. */
export const AddSongField = z.enum(["youtubeUrl", "lrclibId", "title", "artist", "offsetMs"]);
export type AddSongField = z.infer<typeof AddSongField>;

/** What the form posts: strings only (`FormData`). Each is trimmed and at most 500 characters. */
const FormText = z.string().trim().max(500);
/** A typed value sent back to the form: trimmed and cut at the same 500 characters. */
export const echoFormText = (value: unknown): string =>
  typeof value === "string" ? value.trim().slice(0, 500) : "";
export const AddSongForm = z.object({
  youtubeUrl: FormText,
  lrclib: FormText,
  title: FormText.optional(),
  artist: FormText.optional(),
  offsetMs: FormText.optional(),
});
export type AddSongForm = z.infer<typeof AddSongForm>;

export type ToAddSongInput =
  { ok: true; input: AddSongInput } | { ok: false; fields: AddSongField[] };

const FORM_KEYS = ["youtubeUrl", "lrclib", "title", "artist", "offsetMs"] as const;
const FIELD_OF_KEY: Record<(typeof FORM_KEYS)[number], AddSongField> = {
  youtubeUrl: "youtubeUrl",
  lrclib: "lrclibId",
  title: "title",
  artist: "artist",
  offsetMs: "offsetMs",
};

/**
 * Browser strings -> the same `AddSongInput` the API validates (one source of rules). Keys the
 * browser adds on its own are ignored. Errors name fields only, never the typed values.
 */
export function toAddSongInput(raw: Record<string, unknown>): ToAddSongInput {
  const text: Record<string, string> = {};
  const bad = new Set<AddSongField>();
  for (const key of FORM_KEYS) {
    const value = typeof raw[key] === "string" ? raw[key] : "";
    const parsed = FormText.safeParse(value);
    if (parsed.success) text[key] = parsed.data;
    else {
      text[key] = "";
      bad.add(FIELD_OF_KEY[key]);
    }
  }

  const candidate: Record<string, unknown> = { youtubeUrl: text.youtubeUrl };
  // The form always asks for the id; only the API searches by title and artist (S-036).
  const lrclibId = parseLrclibId(text.lrclib);
  if (lrclibId === null) bad.add("lrclibId");
  candidate.lrclibId = lrclibId ?? 1;
  if (text.title) candidate.title = text.title;
  if (text.artist) candidate.artist = text.artist;
  if (text.offsetMs) {
    if (/^[+-]?\d+$/.test(text.offsetMs)) candidate.offsetMs = Number(text.offsetMs);
    else bad.add("offsetMs");
  }

  const result = AddSongInput.safeParse(candidate);
  if (!result.success) {
    for (const issue of result.error.issues) {
      const parsed = AddSongField.safeParse(issue.path[0]);
      bad.add(parsed.success ? parsed.data : "lrclibId");
    }
  }
  if (bad.size > 0 || !result.success) return { ok: false, fields: [...bad] };
  return { ok: true, input: result.data };
}

/** What the progress page shows: ids and codes only, never a title, a lyric or provider text. */
export type SongProgress =
  | { step: "notFound" }
  | { step: "fetching"; songId: string }
  | { step: "translating"; songId: string }
  | {
      step: "waiting";
      songId: string;
      reason?: SongTranslationReason;
      translatorConfigured: boolean;
      retryAfter?: string;
    }
  | {
      step: "failed";
      songId: string;
      reason: SongFailureReason;
      canRetry: boolean;
      candidateIds?: number[];
    }
  | { step: "published"; songId: string; href: `/songs/${string}` };

/** The state an add-song Server Action hands back to the form (failures only; success redirects). */
export type AddSongFormState = null | {
  ok: false;
  code: "unauthenticated" | "forbidden" | "invalidInput" | "serverError";
  fields?: AddSongField[];
  /** The strings the owner typed, to refill the form (only with `invalidInput`). */
  values?: Record<string, string>;
};

/** What the retry actions answer. */
export type SongRetryResult =
  | { ok: true; progress: SongProgress }
  | {
      ok: false;
      code: "unauthenticated" | "forbidden" | "notFound" | "notAllowed" | "serverError";
    };

/** Limits of a pasted song (S-046). `totalChars` counts the text as sent, newlines included. */
export const PASTED_LIMITS = { lines: 200, lineChars: 200, totalChars: 10_000 } as const;
const MAX_TIME_MS = 6 * 3_600_000;

const PastedName = z.string().trim().min(1).max(200);

/** The first step of the paste flow (S-046). `lyrics` is the raw pasted text. */
export const PastedSongDetails = z.object({
  youtubeUrl: z
    .string()
    .trim()
    .max(500)
    .refine((link) => parseYouTubeId(link) !== null),
  title: PastedName,
  artist: PastedName,
  lyrics: z
    .string()
    .max(PASTED_LIMITS.totalChars)
    .refine((text) => {
      const lines = lyricLines(text);
      return (
        lines.length > 0 &&
        lines.length <= PASTED_LIMITS.lines &&
        lines.every((line) => line.length <= PASTED_LIMITS.lineChars)
      );
    }),
  origin: PastedOrigin,
});
export type PastedSongDetails = z.infer<typeof PastedSongDetails>;

/** The tapped video times: whole ms, each after the one before, all before the video ends. */
export const PastedTimes = z
  .object({
    startsMs: z
      .array(z.number().int().nonnegative().max(MAX_TIME_MS))
      .max(PASTED_LIMITS.lines)
      .refine((starts) => starts.every((t, i) => i === 0 || t > starts[i - 1])),
    durationMs: z.number().positive(),
  })
  .refine(({ startsMs, durationMs }) => startsMs.every((t) => t < durationMs));

/** What "Guardar" sends. The server splits the text itself, so times and lines cannot drift. */
export type PastedSongInput = PastedSongDetails & z.infer<typeof PastedTimes>;

/** The fields the admin sees an error on. */
export type PastedField =
  "youtubeUrl" | "title" | "artist" | "lyrics" | "originKind" | "originDetail" | "originUrl";

/** Never carries lyrics. */
export type PastedRefusal =
  | { ok: false; code: "unauthenticated" | "forbidden" | "serverError" }
  | { ok: false; code: "invalidInput"; fields: PastedField[] }
  | { ok: false; code: "duplicate"; progress: SongProgress };
export type CheckPastedSongResult = { ok: true; songId: string } | PastedRefusal;
export type SavePastedSongResult =
  | CheckPastedSongResult
  | { ok: false; code: "missingTimes"; missing: number }
  | { ok: false; code: "badTimes" | "videoUnavailable" };
