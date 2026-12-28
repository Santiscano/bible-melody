import "server-only";
import {
  SongTranslation,
  type SongStatusAnswer,
  type SongTranslationReason,
} from "@/schemas/songs";
import { assembleSong, lineVerses } from "../../domain/song-build";
import { loadGlossary } from "../../domain/glossary";
import { repeatsOnce } from "../../domain/lrc";
import { translateVerses } from "../../domain/translation";
import {
  claimTranslation,
  finishTranslation,
  findPendingSource,
  markIngestionPublished,
} from "../../repositories/song-ingestions";
import { publishSong } from "../../repositories/songs";
import { geminiTranslator, TranslatorError } from "./gemini";
import { geminiConfig, type GeminiConfig } from "./gemini-config";
import { PROMPT_VERSION } from "./gemini-prompt";
import { getIngestionStatus, TRANSLATION_STALE_MS } from "./status";
import { translatorGate } from "./translator-gate";

export { geminiConfig };

// The automatic EN->ES step (ADR-0011). Everything is inside try blocks: whatever fails, a song
// stays `pendingTranslation` with a reason code, and only the reason or the error's name is
// logged. Lyrics, Spanish text, the key and Google's answers never reach a log, an answer or the
// database (S-035 AC6, licensing G5).

type Scheduler = (task: () => Promise<void>) => void;

const staleBefore = (now: Date) => new Date(now.getTime() - TRANSLATION_STALE_MS);
const log = (videoId: string, attempt: number, outcome: string) =>
  console.info(`[songs-translate] ${videoId} attempt ${attempt}: ${outcome}`);

/** Translates and publishes one claimed attempt. Never throws. */
async function translateClaimed(videoId: string, attempt: number, config: GeminiConfig) {
  let reason: SongTranslationReason | typeof SOURCE_GONE | null;
  try {
    const open = await translatorGate.check();
    reason = open.ok ? await translateAndPublish(videoId, config) : open.reason;
  } catch (error) {
    reason = error instanceof TranslatorError ? error.reason : "translatorUnavailable";
    if (!(error instanceof TranslatorError))
      console.error(`[songs-translate] ${videoId} attempt ${attempt}: ${(error as Error).name}`);
  }
  if (reason === null) return log(videoId, attempt, "published");
  // A source that vanished leaves nothing to publish: end the attempt so it never stays `running`
  // (a no-op when the song was published meanwhile, which already cleared the attempt).
  const finalReason = reason === SOURCE_GONE ? "translationInterrupted" : reason;
  try {
    await finishTranslation(videoId, attempt, finalReason);
  } catch (error) {
    console.error(`[songs-translate] ${videoId} attempt ${attempt}: ${(error as Error).name}`);
  }
  log(
    videoId,
    attempt,
    reason === SOURCE_GONE ? "stopped, the song was published or removed meanwhile" : reason,
  );
}

/** The attempt ended without a song and without a failure to report: the source was gone. */
const SOURCE_GONE = "sourceGone";

/** Null when published, `SOURCE_GONE` when nothing was left to translate, else the waiting reason. */
async function translateAndPublish(
  videoId: string,
  config: GeminiConfig,
): Promise<SongTranslationReason | typeof SOURCE_GONE | null> {
  const pending = await findPendingSource(videoId);
  if (!pending?.source) return SOURCE_GONE; // published, deleted or changed meanwhile
  const source = {
    ...pending.source,
    title: pending.title,
    artist: pending.artist,
    offsetMs: pending.offsetMs,
  };
  const glossary = await loadGlossary();
  const { unique, spread } = repeatsOnce(lineVerses(source));
  const ask = geminiTranslator({
    apiKey: config.apiKey,
    model: config.model,
    gate: translatorGate,
    glossary,
  });
  const result = await translateVerses(unique, glossary, ask);
  if (result.failures.length) return "translationInvalid";

  const translation = SongTranslation.parse({
    method: "llm",
    model: result.model,
    promptVersion: PROMPT_VERSION,
    producer: "gemini",
    translatedAt: new Date(),
    verses: spread(result.translations),
  });
  let song;
  try {
    song = assembleSong(source, translation, glossary);
  } catch {
    return "translationInvalid"; // the shared checks refused it: the session procedure takes over
  }
  // Insert-only: a song published in a session meanwhile is never overwritten.
  const { written } = await publishSong(song, { insertOnly: true });
  await markIngestionPublished(videoId);
  return written ? null : SOURCE_GONE;
}

/**
 * The automatic step, run right after ingestion in the same `after()` job. No key (or a cap of 0):
 * returns before any write or request. Claimed by one worker at a time; published songs are never
 * claimed.
 */
export async function runAutoTranslation(videoId: string): Promise<void> {
  try {
    const config = geminiConfig();
    if (!config) return;
    const now = new Date();
    const attempt = await claimTranslation(videoId, now, staleBefore(now));
    if (attempt === null) return;
    await translateClaimed(videoId, attempt, config);
  } catch (error) {
    console.error(`[songs-translate] ${videoId}: ${(error as Error).name}`);
  }
}

export type TranslationRequest =
  | { kind: "notFound" }
  | { kind: "notConfigured" }
  | { kind: "started"; answer: SongStatusAnswer }
  | { kind: "answer"; answer: SongStatusAnswer };

/**
 * Owner-triggered later attempt (`POST /api/songs/[id]/translation`). Starts the work through
 * `schedule` only when the claim succeeds; otherwise answers with the current status.
 */
export async function requestTranslation(
  videoId: string,
  { schedule }: { schedule: Scheduler },
): Promise<TranslationRequest> {
  const current = await getIngestionStatus(videoId);
  if (!current) return { kind: "notFound" };
  const config = geminiConfig();
  if (!config) return { kind: "notConfigured" };
  if (current.status !== "pendingTranslation" || current.translating)
    return { kind: "answer", answer: current };

  const open = await translatorGate.check();
  if (!open.ok)
    return {
      kind: "answer",
      answer: { ...current, reason: open.reason, retryAfter: open.retryAfter.toISOString() },
    };

  const now = new Date();
  const attempt = await claimTranslation(videoId, now, staleBefore(now));
  if (attempt === null) {
    // Someone else took it between the read and the claim: say what the record says now.
    return { kind: "answer", answer: (await getIngestionStatus(videoId)) ?? current };
  }
  schedule(() => translateClaimed(videoId, attempt, config));
  return {
    kind: "started",
    answer: { songId: current.songId, status: "pendingTranslation", translating: true },
  };
}
