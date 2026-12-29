import "server-only";
import { z } from "zod";
import { parseYouTubeId } from "@/lib/youtube";
import type { SongFailureReason, SongSource } from "@/schemas/songs";
import { parseLrc } from "../../domain/lrc";
import { chooseLyrics } from "../../domain/lyrics-match";
import { raiseLrclibNotBefore, readLrclibNotBefore } from "../../repositories/rate-limits";

/** LRCLIB asks clients to identify themselves. No personal details. */
export const LRCLIB_USER_AGENT = "bible-melody/0.1 (+https://github.com/Santiscano/bible-melody)";

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
type LrclibSongSource = SongSource & { lrclib: NonNullable<SongSource["lrclib"]> };
export type SongSourceResult =
  | { ok: true; source: LrclibSongSource }
  /** `retryAtMs` (epoch ms) is set only when a Retry-After deadline is the cause. */
  | { ok: false; reason: SongFailureReason; retryAtMs?: number; candidateIds?: number[] };
/** An LRCLIB id, or what to search it by (S-036). */
export type LyricsWanted = number | { title: string; artist: string };
/** Where the LRCLIB deadline is shared between processes (S-037). Epoch ms in and out. */
export type LrclibDeadlineStore = {
  read(): Promise<number | null>;
  raise(untilMs: number): Promise<void>;
};
const mongoDeadlines: LrclibDeadlineStore = {
  read: async () => (await readLrclibNotBefore())?.getTime() ?? null,
  raise: (untilMs) => raiseLrclibNotBefore(new Date(untilMs)),
};
export type FetchSongSourceOptions = {
  /** Injected in tests. Defaults to the global `fetch`, read at call time. */
  fetch?: Fetch;
  timeoutMs: number;
  /** Injected in tests: the jitter source, in [0, 1). Defaults to `Math.random`. */
  random?: () => number;
  /** Injected in tests. Defaults to the MongoDB-backed store. */
  deadlines?: LrclibDeadlineStore;
};

const Oembed = z.object({ title: z.string(), author_name: z.string() });
const Lrclib = z.object({
  id: z.number(),
  artistName: z.string(),
  trackName: z.string(),
  duration: z.number(),
  syncedLyrics: z.string().nullable(),
});

/** Search results. Incomplete records are left out, so one of them does not spoil the search. */
const LrclibResults = z.array(z.unknown()).transform((items, ctx) => {
  const good = items.flatMap((item) => Lrclib.safeParse(item).data ?? []);
  if (items.length && !good.length) ctx.addIssue({ code: "custom", message: "no readable record" });
  return good;
});

// One LRCLIB request at a time for the whole process (licensing A1). A failed call never
// blocks the ones behind it. Kept on globalThis so every route bundle shares the same queue.
const queue = globalThis as typeof globalThis & {
  __lrclibQueue?: Promise<unknown>;
  /** Epoch ms before which no LRCLIB call may go out (A2). */
  __lrclibNotBefore?: number;
};
function oneAtATime<T>(task: () => Promise<T>): Promise<T> {
  const run = (queue.__lrclibQueue ?? Promise.resolve()).then(task);
  queue.__lrclibQueue = run.catch(() => undefined);
  return run;
}

/** Wait used when LRCLIB answers 503 without a usable `Retry-After`. */
const DEFAULT_BACKOFF_MS = 60_000;
/** Extra random wait on top of `Retry-After`, as a fraction of it (A2: "add jitter"). */
const MAX_JITTER = 0.3;

/** `Retry-After` is delay-seconds or an HTTP date. Returns ms, or null when unusable. */
function retryAfterMs(header: string | null, now: number): number | null {
  if (!header) return null;
  const value = header.trim();
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

/** Records the process-wide deadline after a 429 or 503 (never moves it earlier). */
function holdOff(res: Response, random: () => number): number {
  const now = Date.now();
  const wait = retryAfterMs(res.headers.get("retry-after"), now) ?? DEFAULT_BACKOFF_MS;
  const until = now + wait * (1 + MAX_JITTER * random());
  queue.__lrclibNotBefore = Math.max(queue.__lrclibNotBefore ?? 0, until);
  return until;
}

/** Only the error class name is logged: a message could quote third-party payloads. */
const errorName = (error: unknown) => (error instanceof Error ? error.name : "unknown");

/** Test-only: forget the Retry-After deadline. */
export function resetLrclibBackoffForTests(): void {
  delete queue.__lrclibNotBefore;
}

const watchUrl = (videoId: string) => `https://www.youtube.com/watch?v=${videoId}`;

/** Title and channel from YouTube's oEmbed, or null when it does not give the video. */
export async function fetchVideoInfo(
  videoId: string,
  { fetch: injected, timeoutMs }: Pick<FetchSongSourceOptions, "fetch" | "timeoutMs">,
): Promise<Pick<SongSource, "videoUrl" | "videoTitle" | "channelTitle"> | null> {
  const get: Fetch = injected ?? ((input, init) => globalThis.fetch(input, init));
  const videoUrl = watchUrl(videoId);
  try {
    const res = await get(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(videoUrl)}`,
      { signal: AbortSignal.timeout(timeoutMs) },
    );
    if (!res.ok) return null;
    const video = Oembed.parse(await res.json());
    return { videoUrl, videoTitle: video.title, channelTitle: video.author_name };
  } catch {
    return null;
  }
}

/** The one place that reads LRCLIB's lyrics (with the video's title), for the scripts and the API. */
export async function fetchSongSource(
  linkOrId: string,
  wanted: LyricsWanted,
  {
    fetch: injected,
    timeoutMs,
    random = Math.random,
    deadlines = mongoDeadlines,
  }: FetchSongSourceOptions,
): Promise<SongSourceResult> {
  const get: Fetch = injected ?? ((input, init) => globalThis.fetch(input, init));
  const videoId = parseYouTubeId(linkOrId) ?? (/^[\w-]{11}$/.test(linkOrId) ? linkOrId : null);
  if (!videoId) return { ok: false, reason: "videoUnavailable" };
  const video = await fetchVideoInfo(videoId, { fetch: injected, timeoutMs });
  if (!video) return { ok: false, reason: "videoUnavailable" };

  const entryUrl = (id: number) => `https://lrclib.net/api/get/${id}`;
  // Errors are mapped to reason codes and dropped: a parse error of the body would quote lyrics.
  const ask = <T>(url: string, schema: z.ZodType<T>) =>
    oneAtATime(async () => {
      // Inside a Retry-After window nothing goes out: the song fails, the owner retries later (A2).
      // The window is the later of this process's memory and the shared record (S-037).
      let stored: number | null = null;
      try {
        stored = await deadlines.read();
      } catch (error) {
        console.warn(`[lrclib] deadline store unreadable: ${errorName(error)}`);
      }
      const notBefore = Math.max(queue.__lrclibNotBefore ?? 0, stored ?? 0);
      if (Date.now() < notBefore) return { retryAtMs: notBefore };
      try {
        const res = await get(url, {
          headers: { "User-Agent": LRCLIB_USER_AGENT },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (res.status === 429 || res.status === 503) {
          const until = holdOff(res, random);
          try {
            await deadlines.raise(until);
          } catch (error) {
            console.warn(`[lrclib] deadline store write failed: ${errorName(error)}`);
          }
          return { retryAtMs: until };
        }
        if (res.status === 404) return "lyricsNotFound" as const;
        if (!res.ok) return "lyricsUnavailable" as const;
        return { body: schema.parse(await res.json()) };
      } catch {
        return "lyricsUnavailable" as const;
      }
    });
  const byId = typeof wanted === "number";
  // A search answer already carries the lyrics: one call either way (licensing A4).
  const answer = byId
    ? await ask(
        entryUrl(wanted),
        Lrclib.transform((entry) => [entry]),
      )
    : await ask(
        `https://lrclib.net/api/search?${new URLSearchParams({ track_name: wanted.title, artist_name: wanted.artist })}`,
        LrclibResults,
      );
  if (typeof answer === "string") return { ok: false, reason: answer };
  if ("retryAtMs" in answer) {
    return { ok: false, reason: "lyricsUnavailable", retryAtMs: answer.retryAtMs };
  }
  let lyrics = answer.body[0];
  if (!byId) {
    const choice = chooseLyrics(answer.body, wanted);
    if (choice.kind === "none") return { ok: false, reason: "lyricsNotFound" };
    if (choice.kind === "ambiguous")
      return { ok: false, reason: "lyricsAmbiguous", candidateIds: choice.ids };
    lyrics = choice.candidate;
  }
  if (!lyrics.syncedLyrics) return { ok: false, reason: "lyricsNotFound" };
  const lines = parseLrc(lyrics.syncedLyrics, Math.round(lyrics.duration * 1000));
  if (lines.length === 0) return { ok: false, reason: "lyricsNotFound" };

  return {
    ok: true,
    source: {
      videoId,
      ...video,
      fetchedAt: new Date(),
      lrclib: {
        id: lyrics.id,
        url: entryUrl(byId ? wanted : lyrics.id),
        artistName: lyrics.artistName,
        trackName: lyrics.trackName,
        duration: lyrics.duration,
        ...(!byId && { foundBy: "search" as const }),
      },
      lines,
    },
  };
}
