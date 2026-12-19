import "server-only";
import { parseYouTubeId } from "@/lib/youtube";
import type { AddSongInput, SongIngestionStatus, SongStatusAnswer } from "@/schemas/songs";
import {
  findIngestionStatus,
  findRunningRequest,
  finishAttempt,
  insertIngestion,
  restartIngestion,
  type IngestionStatusRow,
} from "../../repositories/song-ingestions";
import { songExists, songLineCount } from "../../repositories/songs";
import { fetchSongSource } from "./sources";

/** An `ingested` record this old lost its `after()` job (restart, reload): it counts as failed. */
export const STALE_AFTER_MS = 5 * 60_000;
/** Per outbound call in the API. The CLI keeps 30 s. */
const API_TIMEOUT_MS = 15_000;

export type StartResult = { songId: string; status: SongIngestionStatus; started: boolean };
type Scheduler = (task: () => Promise<void>) => void;

const isStale = (row: IngestionStatusRow, now: Date) =>
  row.status === "ingested" && now.getTime() - row.updatedAt.getTime() > STALE_AFTER_MS;

/** What the owner sees for a record: a stale `ingested` reads as `failed / interrupted`. */
function answerOf(row: IngestionStatusRow, now: Date): SongStatusAnswer {
  if (isStale(row, now)) return { songId: row._id, status: "failed", reason: "interrupted" };
  return {
    songId: row._id,
    status: row.status,
    ...(row.status === "pendingTranslation" && row.lineCount !== undefined
      ? { lineCount: row.lineCount }
      : {}),
    ...(row.status === "failed" && row.reason ? { reason: row.reason } : {}),
  };
}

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
  return { songId: videoId, status: row ? answerOf(row, now).status : "ingested", started: false };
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
      const fetched = await fetchSongSource(videoId, request.lrclibId, {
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
    await finishAttempt(videoId, attempt, result, new Date());
    console.info(
      `[songs-api] ${videoId} attempt ${attempt}: ${result.ok ? "pendingTranslation" : `failed ${result.reason}`}`,
    );
  } catch (error) {
    console.error(`[songs-api] ${videoId} attempt ${attempt}: ${(error as Error).name}`);
  }
}

/** `songs` wins (published), then the ingestion record, else null. */
export async function getIngestionStatus(
  videoId: string,
  now = new Date(),
): Promise<SongStatusAnswer | null> {
  if (!/^[\w-]{11}$/.test(videoId)) return null;
  const lineCount = await songLineCount(videoId);
  if (lineCount !== null) return { songId: videoId, status: "published", lineCount };
  const row = await findIngestionStatus(videoId);
  return row ? answerOf(row, now) : null;
}
