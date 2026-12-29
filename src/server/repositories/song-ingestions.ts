import "server-only";
import type {
  AddSongInput,
  SongFailureReason,
  SongIngestion,
  SongSource,
  SongTranslationReason,
} from "@/schemas/songs";
import { songIngestions } from "../db/collections";

/** What the status answer needs: never the lines. */
const STATUS = {
  status: 1,
  reason: 1,
  candidateIds: 1,
  attempt: 1,
  lineCount: 1,
  updatedAt: 1,
  translation: 1,
} as const;
export type IngestionStatusRow = Pick<
  SongIngestion,
  | "_id"
  | "status"
  | "reason"
  | "candidateIds"
  | "attempt"
  | "lineCount"
  | "updatedAt"
  | "translation"
>;

const requestOf = ({
  lrclibId,
  title,
  artist,
  offsetMs,
}: AddSongInput): SongIngestion["request"] => ({
  ...(lrclibId !== undefined && { lrclibId }),
  ...(title !== undefined && { title }),
  ...(artist !== undefined && { artist }),
  ...(offsetMs !== undefined && { offsetMs }),
});

/** A record that a new attempt may replace: `failed`, or `ingested` and interrupted. */
const restartable = (videoId: string, staleBefore: Date) => ({
  _id: videoId,
  $or: [
    { status: "failed" as const },
    { status: "ingested" as const, updatedAt: { $lt: staleBefore } },
  ],
});

/** Inserts the record; `false` when one for this video already exists (unique `_id`). */
async function insertNew(record: SongIngestion): Promise<boolean> {
  try {
    await (await songIngestions()).insertOne(record);
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return false;
    throw error;
  }
}

/** First attempt. `false` when a record for this video already exists (unique `_id`). */
export async function insertIngestion(
  videoId: string,
  input: AddSongInput,
  now: Date,
): Promise<boolean> {
  const request = requestOf(input);
  return insertNew({
    _id: videoId,
    status: "ingested",
    attempt: 1,
    request,
    offsetMs: request.offsetMs ?? 0,
    startedAt: now,
    updatedAt: now,
  });
}

/**
 * New attempt on a `failed` record, or on an `ingested` one that was not touched since
 * `staleBefore`. Atomic: of several concurrent callers exactly one gets the new attempt number.
 */
export async function restartIngestion(
  videoId: string,
  input: AddSongInput,
  now: Date,
  staleBefore: Date,
): Promise<number | null> {
  const request = requestOf(input);
  const updated = await (
    await songIngestions()
  ).findOneAndUpdate(
    restartable(videoId, staleBefore),
    {
      $inc: { attempt: 1 },
      $set: {
        status: "ingested",
        request,
        offsetMs: request.offsetMs ?? 0,
        startedAt: now,
        updatedAt: now,
      },
      $unset: { reason: "", candidateIds: "", source: "", lineCount: "", title: "", artist: "" },
    },
    { returnDocument: "after", projection: { attempt: 1 } },
  );
  return updated?.attempt ?? null;
}

/**
 * A pasted song (S-046) is stored once, already waiting for its translation: a new record, or a new
 * attempt over a `failed` or interrupted one. Of several concurrent callers exactly one gets the
 * attempt number; the others get null and nothing changes.
 */
export async function savePastedSource(
  videoId: string,
  song: { title: string; artist: string; source: SongSource },
  now: Date,
  staleBefore: Date,
): Promise<number | null> {
  const { title, artist, source } = song;
  const fields = {
    status: "pendingTranslation" as const,
    request: { title, artist },
    title,
    artist,
    offsetMs: 0,
    lineCount: source.lines.length,
    source,
    startedAt: now,
    updatedAt: now,
  };
  if (await insertNew({ _id: videoId, attempt: 1, ...fields })) return 1;
  const updated = await (
    await songIngestions()
  ).findOneAndUpdate(
    restartable(videoId, staleBefore),
    {
      $inc: { attempt: 1 },
      $set: fields,
      $unset: { reason: "", candidateIds: "", translation: "" },
    },
    { returnDocument: "after", projection: { attempt: 1 } },
  );
  return updated?.attempt ?? null;
}

export async function findIngestionStatus(videoId: string): Promise<IngestionStatusRow | null> {
  return (await songIngestions()).findOne<IngestionStatusRow>(
    { _id: videoId },
    { projection: STATUS },
  );
}

/** The request of an attempt that is still the current one and still running, else null. */
export async function findRunningRequest(
  videoId: string,
  attempt: number,
): Promise<SongIngestion["request"] | null> {
  const found = await (
    await songIngestions()
  ).findOne({ _id: videoId, attempt, status: "ingested" }, { projection: { request: 1 } });
  return found?.request ?? null;
}

export type AttemptResult =
  | { ok: true; source: SongSource; title: string; artist: string }
  | { ok: false; reason: SongFailureReason; candidateIds?: number[] };

/** Writes the result only if the record is still this attempt and still running. */
export async function finishAttempt(
  videoId: string,
  attempt: number,
  result: AttemptResult,
  now: Date,
): Promise<boolean> {
  const set = result.ok
    ? {
        status: "pendingTranslation" as const,
        title: result.title,
        artist: result.artist,
        lineCount: result.source.lines.length,
        source: result.source,
        updatedAt: now,
      }
    : {
        status: "failed" as const,
        reason: result.reason,
        ...(result.candidateIds && { candidateIds: result.candidateIds }),
        updatedAt: now,
      };
  const { matchedCount } = await (
    await songIngestions()
  ).updateOne({ _id: videoId, attempt, status: "ingested" }, { $set: set });
  return matchedCount === 1;
}

/** The lines and provenance of a song waiting for its translation, for `song-pull`. */
export async function findPendingSource(
  videoId: string,
): Promise<Pick<SongIngestion, "_id" | "title" | "artist" | "offsetMs" | "source"> | null> {
  return (await songIngestions()).findOne(
    { _id: videoId, status: "pendingTranslation" },
    { projection: { title: 1, artist: 1, offsetMs: 1, source: 1 } },
  );
}

/**
 * Idempotent. Drops the lines: the published song holds them now. Only a record waiting for its
 * translation (or already published) moves: a failed or in-flight attempt keeps its state.
 */
export async function markIngestionPublished(videoId: string, now = new Date()): Promise<void> {
  await (
    await songIngestions()
  ).updateOne(
    { _id: videoId, status: { $in: ["pendingTranslation", "published"] } },
    {
      $set: { status: "published", updatedAt: now },
      $unset: { source: "", reason: "", translation: "" },
    },
  );
}

/**
 * Takes the automatic translation of a waiting song: new, failed, or `running` since before
 * `staleBefore` (its worker is gone). Atomic: of several callers exactly one gets the attempt
 * number; the others get null (running elsewhere, published, or not waiting).
 */
export async function claimTranslation(
  videoId: string,
  now: Date,
  staleBefore: Date,
): Promise<number | null> {
  const updated = await (
    await songIngestions()
  ).findOneAndUpdate(
    {
      _id: videoId,
      status: "pendingTranslation",
      $or: [
        { translation: { $exists: false } },
        { "translation.state": "failed" },
        { "translation.state": "running", "translation.updatedAt": { $lt: staleBefore } },
      ],
    },
    {
      $set: {
        "translation.state": "running",
        "translation.startedAt": now,
        "translation.updatedAt": now,
      },
      $unset: { "translation.reason": "" },
      $inc: { "translation.attempt": 1 },
    },
    { returnDocument: "after", projection: { translation: 1 } },
  );
  return updated?.translation?.attempt ?? null;
}

/** Marks the attempt failed with its reason code, only if it is still this attempt and running. */
export async function finishTranslation(
  videoId: string,
  attempt: number,
  reason: SongTranslationReason,
  now = new Date(),
): Promise<boolean> {
  const { matchedCount } = await (
    await songIngestions()
  ).updateOne(
    {
      _id: videoId,
      status: "pendingTranslation",
      "translation.attempt": attempt,
      "translation.state": "running",
    },
    {
      $set: {
        "translation.state": "failed",
        "translation.reason": reason,
        "translation.updatedAt": now,
      },
    },
  );
  return matchedCount === 1;
}

/**
 * The stored request of a record that may be retried: `failed`, or an `ingested` one not touched
 * since `staleBefore` (an interrupted attempt; same rule as `restartIngestion`). Else null.
 */
export async function findRetryRequest(
  videoId: string,
  staleBefore: Date,
): Promise<SongIngestion["request"] | null> {
  const found = await (
    await songIngestions()
  ).findOne(restartable(videoId, staleBefore), { projection: { request: 1 } });
  return found?.request ?? null;
}
