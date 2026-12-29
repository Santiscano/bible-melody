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
    /** Who wrote the Spanish (songs, S-035). Absent = in-session, as before. */
    producer: z.enum(["session", "gemini"]).optional(),
    translatedAt: z.coerce.date().optional(),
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

const OriginDetail = z.string().trim().min(1).max(200);

/** Where pasted lyrics were copied from (S-046, licensing P1 and P3). A closed choice. */
export const PastedOrigin = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("officialSite"),
    detail: OriginDetail,
    /** Shown as a link; the app never requests it. */
    url: z
      .string()
      .trim()
      .pipe(z.url({ protocol: /^https?$/ }).max(500)),
  }),
  z.object({ kind: z.literal("booklet"), detail: OriginDetail }),
  z.object({ kind: z.literal("byEar"), detail: OriginDetail.optional() }),
]);
export type PastedOrigin = z.infer<typeof PastedOrigin>;

/** Provenance of lyrics the admin pasted; `fetchedAt` is when they were added. */
export const PastedLyrics = z.object({
  source: z.literal("pasted"),
  origin: PastedOrigin,
  fetchedAt: z.date(),
  license: z.string(),
});

export const LyricLine = z
  .object({
    idx: z.number().int().nonnegative(),
    startMs: z.number().int().nonnegative(),
    endMs: z.number().int().positive(),
    textEn: z.string().min(1),
    textEs: z.string().min(1),
    phrasePairs: z.array(PhrasePair).min(1),
    translation: Verse.shape.translation,
  })
  .refine((line) => line.endMs > line.startMs, { message: "A line must end after it starts" });

/** A song: an embedded YouTube video and its synced lyrics. Lyrics are private (S-011 licence). */
export const Song = z.object({
  _id: z.string().regex(/^[\w-]{11}$/),
  youtubeVideoId: z.string().regex(/^[\w-]{11}$/),
  title: z.string().min(1),
  artist: z.string().min(1),
  channelTitle: z.string().min(1),
  /** Added to the video time to find the current line: positive shows the lyrics earlier. */
  offsetMs: z.number().int(),
  lines: z.array(LyricLine).min(1),
  lyrics: z.discriminatedUnion("source", [
    z.object({
      source: z.literal("lrclib"),
      lrclibId: z.number().int(),
      url: z.url(),
      fetchedAt: z.date(),
      license: z.string(),
      foundBy: z.literal("search").optional(),
    }),
    PastedLyrics,
  ]),
  /** Title as YouTube shows it: used in the attribution under the player. */
  video: z.object({ url: z.url(), title: z.string().min(1), fetchedAt: z.date() }),
});

export const SaveOffsetInput = z.object({
  songId: z.string().regex(/^[\w-]{11}$/),
  offsetMs: z.number().int(),
});

export type LyricLine = z.infer<typeof LyricLine>;
export type Song = z.infer<typeof Song>;
export type SaveOffsetInput = z.infer<typeof SaveOffsetInput>;
export type SaveOffsetResult =
  { ok: true } | { ok: false; code: "invalid_input" | "unauthenticated" | "server_error" };

/** What the song page receives. */
export type SongView = {
  id: string;
  videoId: string;
  title: string;
  artist: string;
  channelTitle: string;
  videoTitle: string;
  offsetMs: number;
  lines: (Pick<LyricLine, "idx" | "startMs" | "endMs" | "textEn" | "textEs"> & {
    /** Key of the card this line belongs to (S-013). */
    unit: number;
  })[];
  /** Keys of the units already in the deck. */
  minedUnits: number[];
  /** Only for pasted lyrics (S-046). Absent = the LRCLIB credit. */
  credit?: PastedOrigin;
};
export type SongLink = { title: string; artist: string; href: string };
/** One sidebar entry. `name` null = the fallback group ("Otros artistas"), always last. */
export type ArtistSongs = { key: string; name: string | null; songs: SongLink[] };
