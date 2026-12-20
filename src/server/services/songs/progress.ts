import "server-only";
import { VideoId, type SongProgress, type SongStatusAnswer } from "@/schemas/songs";
import { geminiConfig } from "./gemini-config";
import { getIngestionStatus } from "./status";

/**
 * One step for the page out of the API's status answer. Pure. Ids and codes only: no title, lyric,
 * Spanish line or provider text can get through.
 */
export function progressOf(
  answer: SongStatusAnswer,
  translatorConfigured: boolean,
  now: Date = new Date(),
): SongProgress {
  void now;
  const songId = answer.songId;
  switch (answer.status) {
    case "ingested":
      return { step: "fetching", songId };
    case "published":
      return { step: "published", songId, href: `/songs/${songId}` };
    case "failed": {
      const reason = answer.reason;
      if (
        reason !== "lyricsNotFound" &&
        reason !== "lyricsUnavailable" &&
        reason !== "videoUnavailable" &&
        reason !== "interrupted" &&
        reason !== "internalError"
      )
        return { step: "failed", songId, reason: "internalError", canRetry: true };
      return { step: "failed", songId, reason, canRetry: reason !== "lyricsNotFound" };
    }
    case "pendingTranslation": {
      if (answer.translating) return { step: "translating", songId };
      const reason = translationReason(answer.reason);
      if (translatorConfigured && !reason) return { step: "translating", songId };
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
  return progressOf(answer, geminiConfig() !== null, now);
}
