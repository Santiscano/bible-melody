import "server-only";
import { VideoId, type SongProgress, type SongStatusAnswer } from "@/schemas/songs";
import { geminiConfig } from "./gemini-config";
import { getIngestionStatus } from "./status";

/**
 * One step for the page out of the API's status answer. Pure. Ids and codes only: no title, lyric,
 * Spanish line or provider text can get through.
 */
export function progressOf(answer: SongStatusAnswer, translatorConfigured: boolean): SongProgress {
  const songId = answer.songId;
  switch (answer.status) {
    case "ingested":
      return { step: "fetching", songId };
    case "published":
      return { step: "published", songId, href: `/songs/${songId}` };
    case "failed": {
      const reason = retryableReason(answer.reason);
      return reason === null
        ? { step: "failed", songId, reason: "internalError", canRetry: true }
        : {
            step: "failed",
            songId,
            reason: reason.reason,
            canRetry: reason.canRetry,
            ...(answer.candidateIds && { candidateIds: answer.candidateIds }),
          };
    }
    case "pendingTranslation": {
      if (answer.translating) return { step: "translating", songId };
      const reason = translationReason(answer.reason);
      return {
        step: "waiting",
        songId,
        ...(reason && { reason }),
        translatorConfigured,
        ...(answer.retryAfter && { retryAfter: answer.retryAfter }),
      };
    }
  }
}

const FAILURE_REASONS = [
  "lyricsNotFound",
  "lyricsAmbiguous",
  "lyricsUnavailable",
  "videoUnavailable",
  "interrupted",
  "internalError",
] as const;

/**
 * The one rule for a failed song: an unknown reason shows as `internalError`; a missing or
 * ambiguous LRCLIB entry cannot be retried as is (an LRCLIB id is needed). `retrySong` uses it too.
 */
export function retryableReason(reason: SongStatusAnswer["reason"]) {
  const known = FAILURE_REASONS.find((r) => r === reason);
  return known
    ? { reason: known, canRetry: known !== "lyricsNotFound" && known !== "lyricsAmbiguous" }
    : null;
}

const TRANSLATION_REASONS = [
  "translationInvalid",
  "translatorQuotaExceeded",
  "translatorUnavailable",
  "translatorDailyCapReached",
  "translationInterrupted",
] as const;
const translationReason = (reason: SongStatusAnswer["reason"]) =>
  TRANSLATION_REASONS.find((known) => known === reason);

/** The step of a song by its id. An invalid or unknown id is `notFound`. */
export async function getSongProgress(id: string, now = new Date()): Promise<SongProgress> {
  if (!VideoId.safeParse(id).success) return { step: "notFound" };
  const answer = await getIngestionStatus(id, now);
  if (!answer) return { step: "notFound" };
  return progressOf(answer, geminiConfig() !== null);
}
