import "server-only";
import type { SongStatusAnswer } from "@/schemas/songs";
import { findIngestionStatus, type IngestionStatusRow } from "../../repositories/song-ingestions";
import { songLineCount } from "../../repositories/songs";
import { getNotBefore } from "../../repositories/translator-usage";
import { nextPacificMidnight } from "./gemini-config";

/** An `ingested` record this old lost its `after()` job (restart, reload): it counts as failed. */
export const STALE_AFTER_MS = 5 * 60_000;
/** A `running` translation this old lost its worker: it reads as interrupted and can be claimed. */
export const TRANSLATION_STALE_MS = 10 * 60_000;

const isStale = (row: IngestionStatusRow, now: Date) =>
  row.status === "ingested" && now.getTime() - row.updatedAt.getTime() > STALE_AFTER_MS;

/** What the owner sees of the last automatic attempt of a waiting song. Reason codes only. */
async function translationPart(
  row: IngestionStatusRow,
  now: Date,
): Promise<Partial<SongStatusAnswer>> {
  const t = row.translation;
  if (!t) return {};
  if (t.state === "running") {
    return now.getTime() - t.updatedAt.getTime() > TRANSLATION_STALE_MS
      ? { reason: "translationInterrupted" }
      : { translating: true };
  }
  if (!t.reason) return {};
  let retryAfter: Date | null = null;
  if (t.reason === "translatorQuotaExceeded") retryAfter = await getNotBefore();
  if (t.reason === "translatorDailyCapReached") retryAfter = nextPacificMidnight(t.updatedAt);
  return {
    reason: t.reason,
    ...(retryAfter && retryAfter > now ? { retryAfter: retryAfter.toISOString() } : {}),
  };
}

/** What the owner sees for a record: a stale `ingested` reads as `failed / interrupted`. */
export async function answerOf(row: IngestionStatusRow, now: Date): Promise<SongStatusAnswer> {
  if (isStale(row, now)) return { songId: row._id, status: "failed", reason: "interrupted" };
  return {
    songId: row._id,
    status: row.status,
    ...(row.status === "pendingTranslation" && row.lineCount !== undefined
      ? { lineCount: row.lineCount }
      : {}),
    ...(row.status === "failed" && row.reason ? { reason: row.reason } : {}),
    ...(row.status === "failed" && row.candidateIds ? { candidateIds: row.candidateIds } : {}),
    ...(row.status === "pendingTranslation" ? await translationPart(row, now) : {}),
  };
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
