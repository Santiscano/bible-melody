import "server-only";
import { loginAttempts } from "../db/collections";

const isDuplicate = (error: unknown) => (error as { code?: number }).code === 11000;

/** The attempts counter of `id`, or 0 when none is stored or its window is over. */
export async function activeFailures(id: string, now: Date): Promise<number> {
  const found = await (
    await loginAttempts()
  ).findOne({ _id: id as never }, { projection: { count: 1, resetAt: 1 }, maxTimeMS: 5000 });
  return found && found.resetAt > now ? found.count : 0;
}

/**
 * Counts one failure. The window starts at the first failure and does not slide; an expired
 * counter (TTL cleanup lags up to a minute) starts again at 1. One atomic upsert.
 */
export async function recordFailure(id: string, now: Date, windowMs: number): Promise<void> {
  const collection = await loginAttempts();
  const live = { $gt: ["$resetAt", now] };
  const bump = () =>
    collection.updateOne(
      { _id: id as never },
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
  try {
    await bump();
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    await bump();
  }
}

export async function clearFailures(id: string): Promise<void> {
  await (await loginAttempts()).deleteOne({ _id: id as never });
}
