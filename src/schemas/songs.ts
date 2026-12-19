import { z } from "zod";
import { parseYouTubeId } from "../lib/youtube";
import { PhrasePair } from "./content";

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
export const SongSource = z.object({
  videoId: z.string(),
  videoUrl: z.url(),
  videoTitle: z.string(),
  channelTitle: z.string(),
  fetchedAt: z.coerce.date(),
  lrclib: z.object({
    id: z.number(),
    url: z.url(),
    artistName: z.string(),
    trackName: z.string(),
    duration: z.number(),
  }),
  lines: z.array(
    z.object({ idx: z.number(), startMs: z.number(), endMs: z.number(), textEn: z.string() }),
  ),
  // Written only by `song-pull` (S-034 T4), from the owner's request.
  title: z.string().optional(),
  artist: z.string().optional(),
  offsetMs: z.number().optional(),
});
export type SongSource = z.infer<typeof SongSource>;

export const SongFailureReason = z.enum([
  "lyricsNotFound",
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

const VideoId = z.string().regex(/^[\w-]{11}$/);
/** Same bounds as `SaveOffsetInput`: 10 s either way. */
const OffsetMs = z.number().int().min(-10_000).max(10_000);

/** `POST /api/songs`. Field names in errors are the only thing the API answers back about it. */
export const AddSongInput = z.strictObject({
  youtubeUrl: z.string().refine((link) => parseYouTubeId(link) !== null),
  lrclibId: z.union([
    z.number().int().positive(),
    z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().positive()),
  ]),
  title: z.string().trim().min(1).max(200).optional(),
  artist: z.string().trim().min(1).max(200).optional(),
  offsetMs: OffsetMs.optional(),
});
export type AddSongInput = z.infer<typeof AddSongInput>;

/** A song that is not published yet (or failed). Published songs live in `songs`. */
export const SongIngestion = z.object({
  _id: VideoId,
  status: SongIngestionStatus,
  reason: SongFailureReason.optional(),
  attempt: z.number().int().positive(),
  request: z.object({
    lrclibId: z.number().int().positive(),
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
  startedAt: z.date(),
  updatedAt: z.date(),
});
export type SongIngestion = z.infer<typeof SongIngestion>;

/** `GET /api/songs/[id]`: ids, state, counts and reason codes only. Never lyrics. */
export const SongStatusAnswer = z.object({
  songId: VideoId,
  status: SongIngestionStatus,
  lineCount: z.number().int().optional(),
  reason: SongFailureReason.optional(),
});
export type SongStatusAnswer = z.infer<typeof SongStatusAnswer>;
