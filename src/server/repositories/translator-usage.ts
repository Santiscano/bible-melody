import "server-only";
import type { TranslatorUsage } from "@/schemas/songs";
import { translatorUsage } from "../db/collections";

const NOT_BEFORE = "gemini:notBefore";
const isDuplicate = (error: unknown) => (error as { code?: number }).code === 11000;

/**
 * Reserves one Gemini call of the day (Pacific date) unless `cap` calls were already reserved.
 * Atomic: concurrent callers never go over the cap. Reserved before the request, so a failed call
 * counts too.
 */
export async function reserveDailyCall(day: string, cap: number): Promise<boolean> {
  if (cap <= 0) return false; // the upsert would otherwise insert `calls: 1` on a day's first call
  const collection = await translatorUsage();
  const _id = `gemini:day:${day}`;
  const reserve = async (upsert: boolean) => {
    const result = await collection.updateOne(
      { _id, calls: { $lt: cap } },
      { $inc: { calls: 1 } },
      { upsert },
    );
    return result.modifiedCount === 1 || result.upsertedCount === 1;
  };
  try {
    return await reserve(true);
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    // The day document exists (cap reached, or a concurrent first call created it): decide on it.
    return reserve(false);
  }
}

/** Calls already reserved on that Pacific day. */
export async function getDailyCalls(day: string): Promise<number> {
  const found = await (
    await translatorUsage()
  ).findOne({ _id: `gemini:day:${day}` }, { projection: { calls: 1 } });
  return found?.calls ?? 0;
}

/** Why no call may leave for now: Google's quota, or Google not answering (503). */
export type WaitReason = NonNullable<TranslatorUsage["reason"]>;

export async function getNotBefore(): Promise<Date | null> {
  return (await getWait())?.until ?? null;
}

/** The not-before with its cause (S-039). A record without a cause is a quota wait. */
export async function getWait(): Promise<{ until: Date; reason: WaitReason } | null> {
  const found = await (
    await translatorUsage()
  ).findOne({ _id: NOT_BEFORE }, { projection: { until: 1, reason: 1 } });
  return found?.until
    ? { until: found.until, reason: found.reason ?? "translatorQuotaExceeded" }
    : null;
}

/**
 * Never moves the instant earlier: the quota is per Google project, not per song. The cause stored
 * is the one of the instant that won.
 */
export async function pushNotBefore(
  until: Date,
  reason: WaitReason = "translatorQuotaExceeded",
): Promise<void> {
  const collection = await translatorUsage();
  const push = () =>
    collection.updateOne(
      { _id: NOT_BEFORE },
      [
        {
          // A missing `until` sorts below every date.
          $set: {
            reason: { $cond: [{ $gt: [until, "$until"] }, reason, "$reason"] },
            until: { $max: ["$until", until] },
          },
        },
      ],
      { upsert: true },
    );
  try {
    await push();
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    await push();
  }
}
