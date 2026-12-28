import "server-only";
import { loginAttempts } from "../db/collections";

const isDuplicate = (error: unknown) => (error as { code?: number }).code === 11000;

/**
 * Takes one of the `limit` attempts of `id`, or returns false when none is left. Check and count are
 * one atomic write, so parallel requests cannot all pass on the same reading. The window starts at
 * the first attempt and does not slide; an expired counter (TTL cleanup lags up to a minute) starts
 * again at 1. A refused attempt writes nothing.
 */
export async function reserveAttempt(
  id: string,
  limit: number,
  now: Date,
  windowMs: number,
): Promise<boolean> {
  const collection = await loginAttempts();
  const live = { $gt: ["$resetAt", now] };
  const take = () =>
    collection.updateOne(
      { _id: id as never, $or: [{ count: { $lt: limit } }, { resetAt: { $lte: now } }] },
      [
        {
          $set: {
            count: { $cond: [live, { $add: ["$count", 1] }, 1] },
            resetAt: { $cond: [live, "$resetAt", new Date(now.getTime() + windowMs)] },
          },
        },
      ],
      { upsert: true },
    );
  // A full counter does not match, so the upsert tries to insert it again: duplicate key. The first
  // insert of a new counter can lose the same way to a parallel one, hence one retry.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await take();
      return true;
    } catch (error) {
      if (!isDuplicate(error)) throw error;
    }
  }
  return false;
}

/** Gives back an attempt that turned out not to be a failure of `id`. */
export async function releaseAttempt(id: string): Promise<void> {
  await (
    await loginAttempts()
  ).updateOne({ _id: id as never, count: { $gt: 0 } }, { $inc: { count: -1 } });
}

export async function clearFailures(id: string): Promise<void> {
  await (await loginAttempts()).deleteOne({ _id: id as never });
}
