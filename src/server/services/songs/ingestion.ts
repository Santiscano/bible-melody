import "server-only";
import { parseYouTubeId } from "@/lib/youtube";
import type { AddSongInput, SongIngestion, SongIngestionStatus } from "@/schemas/songs";
import {
  findIngestionStatus,
  findRunningRequest,
  finishAttempt,
  insertIngestion,
  restartIngestion,
} from "../../repositories/song-ingestions";
import { songExists } from "../../repositories/songs";
import { runAutoTranslation } from "./auto-translation";
import { fetchSongSource, type LyricsWanted } from "./sources";
import { answerOf, getIngestionStatus, STALE_AFTER_MS } from "./status";

/** Per outbound call in the API. The CLI keeps 30 s. */
export const API_TIMEOUT_MS = 15_000;

export { getIngestionStatus, STALE_AFTER_MS };
export type StartResult = { songId: string; status: SongIngestionStatus; started: boolean };
type Scheduler = (task: () => Promise<void>) => void;

/**
 * Accepts a song. Publishes nothing: the fetches run later through `schedule` (Next's `after`).
 * `started` is false when the song already exists (published or not failed): nothing is written.
 */
export async function startIngestion(
  input: AddSongInput,
  { schedule, now = new Date() }: { schedule: Scheduler; now?: Date },
): Promise<StartResult> {
  const videoId = parseYouTubeId(input.youtubeUrl);
  if (!videoId) throw new Error("startIngestion needs a validated YouTube link");
  if (await songExists(videoId)) return { songId: videoId, status: "published", started: false };

  let attempt: number | null = (await insertIngestion(videoId, input, now)) ? 1 : null;
  attempt ??= await restartIngestion(videoId, input, now, new Date(now.getTime() - STALE_AFTER_MS));
  if (attempt !== null) {
    const n = attempt;
    schedule(() => runIngestion(videoId, n));
    return { songId: videoId, status: "ingested", started: true };
  }
  const row = await findIngestionStatus(videoId);
  return {
    songId: videoId,
    status: row ? (await answerOf(row, now)).status : "ingested",
    started: false,
  };
}

/** The id when the owner sent one (no search then); else the title and artist to search by. */
function wantedLyrics({ lrclibId, title, artist }: SongIngestion["request"]): LyricsWanted {
  if (lrclibId !== undefined) return lrclibId;
  if (!title || !artist) throw new Error("A search needs a title and an artist");
  return { title, artist };
}

/** The background work of one attempt. Writes only if it is still the current attempt. */
export async function runIngestion(videoId: string, attempt: number): Promise<void> {
  // Everything is inside one try: whatever fails, only the error's name is logged. Its message
  // may quote a third-party body, and Next would print the whole error of a rejected `after()`.
  try {
    const request = await findRunningRequest(videoId, attempt);
    if (!request) return;
    let result: Parameters<typeof finishAttempt>[2];
    try {
      const fetched = await fetchSongSource(videoId, wantedLyrics(request), {
        timeoutMs: API_TIMEOUT_MS,
      });
      result = fetched.ok
        ? {
            ok: true,
            source: fetched.source,
            title: request.title ?? fetched.source.lrclib.trackName,
            artist: request.artist ?? fetched.source.lrclib.artistName,
          }
        : fetched;
    } catch (error) {
      console.error(`[songs-api] ${videoId} attempt ${attempt}: ${(error as Error).name}`);
      result = { ok: false, reason: "internalError" };
    }
    const written = await finishAttempt(videoId, attempt, result, new Date());
    console.info(
      `[songs-api] ${videoId} attempt ${attempt}: ${result.ok ? "pendingTranslation" : `failed ${result.reason}`}`,
    );
    // Same `after()` job: the song is waiting, so try the automatic translation (no key: no-op).
    if (written && result.ok) await runAutoTranslation(videoId);
  } catch (error) {
    console.error(`[songs-api] ${videoId} attempt ${attempt}: ${(error as Error).name}`);
  }
}
