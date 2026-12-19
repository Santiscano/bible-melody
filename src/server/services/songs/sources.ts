import "server-only";
import { z } from "zod";
import { parseYouTubeId } from "@/lib/youtube";
import type { SongFailureReason, SongSource } from "@/schemas/songs";
import { parseLrc } from "../../domain/lrc";

/** LRCLIB asks clients to identify themselves. No personal details. */
export const LRCLIB_USER_AGENT = "bible-melody/0.1 (+https://github.com/Santiscano/bible-melody)";

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
export type SongSourceResult =
  { ok: true; source: SongSource } | { ok: false; reason: SongFailureReason };
export type FetchSongSourceOptions = {
  /** Injected in tests. Defaults to the global `fetch`, read at call time. */
  fetch?: Fetch;
  timeoutMs: number;
  /** Injected in tests: the jitter source, in [0, 1). Defaults to `Math.random`. */
  random?: () => number;
};

const Oembed = z.object({ title: z.string(), author_name: z.string() });
const Lrclib = z.object({
  id: z.number(),
  artistName: z.string(),
  trackName: z.string(),
  duration: z.number(),
  syncedLyrics: z.string().nullable(),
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
function holdOff(res: Response, random: () => number): void {
  const now = Date.now();
  const wait = retryAfterMs(res.headers.get("retry-after"), now) ?? DEFAULT_BACKOFF_MS;
  const until = now + wait * (1 + MAX_JITTER * random());
  queue.__lrclibNotBefore = Math.max(queue.__lrclibNotBefore ?? 0, until);
}

/** Test-only: forget the Retry-After deadline. */
export function resetLrclibBackoffForTests(): void {
  delete queue.__lrclibNotBefore;
}

/** The one place that reads YouTube's title and LRCLIB's lyrics, for the scripts and the API. */
export async function fetchSongSource(
  linkOrId: string,
  lrclibId: number,
  { fetch: injected, timeoutMs, random = Math.random }: FetchSongSourceOptions,
): Promise<SongSourceResult> {
  const get: Fetch = injected ?? ((input, init) => globalThis.fetch(input, init));
  const videoId = parseYouTubeId(linkOrId) ?? (/^[\w-]{11}$/.test(linkOrId) ? linkOrId : null);
  if (!videoId) return { ok: false, reason: "videoUnavailable" };
  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;

  let video: z.infer<typeof Oembed>;
  try {
    const res = await get(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(videoUrl)}`,
      { signal: AbortSignal.timeout(timeoutMs) },
    );
    if (!res.ok) return { ok: false, reason: "videoUnavailable" };
    video = Oembed.parse(await res.json());
  } catch {
    return { ok: false, reason: "videoUnavailable" };
  }

  // Errors are mapped to reason codes and dropped: a parse error of the body would quote lyrics.
  const url = `https://lrclib.net/api/get/${lrclibId}`;
  const lyrics = await oneAtATime(async () => {
    // Inside a Retry-After window nothing goes out: the song fails, the owner retries later (A2).
    if (Date.now() < (queue.__lrclibNotBefore ?? 0)) return "lyricsUnavailable" as const;
    try {
      const res = await get(url, {
        headers: { "User-Agent": LRCLIB_USER_AGENT },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 429 || res.status === 503) holdOff(res, random);
      if (res.status === 404) return "lyricsNotFound" as const;
      if (!res.ok) return "lyricsUnavailable" as const;
      return Lrclib.parse(await res.json());
    } catch {
      return "lyricsUnavailable" as const;
    }
  });
  if (typeof lyrics === "string") return { ok: false, reason: lyrics };
  if (!lyrics.syncedLyrics) return { ok: false, reason: "lyricsNotFound" };
  const lines = parseLrc(lyrics.syncedLyrics, Math.round(lyrics.duration * 1000));
  if (lines.length === 0) return { ok: false, reason: "lyricsNotFound" };

  return {
    ok: true,
    source: {
      videoId,
      videoUrl,
      videoTitle: video.title,
      channelTitle: video.author_name,
      fetchedAt: new Date(),
      lrclib: {
        id: lyrics.id,
        url,
        artistName: lyrics.artistName,
        trackName: lyrics.trackName,
        duration: lyrics.duration,
      },
      lines,
    },
  };
}
