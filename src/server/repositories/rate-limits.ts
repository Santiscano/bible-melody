import "server-only";
import { rateLimits } from "../db/collections";

const LRCLIB_NOT_BEFORE = "lrclib:notBefore";
const isDuplicate = (error: unknown) => (error as { code?: number }).code === 11000;

/**
 * The shared LRCLIB not-before instant, or null when none is stored. Throws when the stored
 * value is not a Date (corrupt): the caller treats that as unreadable.
 */
export async function readLrclibNotBefore(): Promise<Date | null> {
  const found = await (
    await rateLimits()
  ).findOne({ _id: LRCLIB_NOT_BEFORE }, { projection: { until: 1 }, maxTimeMS: 2000 });
  if (!found) return null;
  if (!(found.until instanceof Date) || Number.isNaN(found.until.getTime())) {
    throw new TypeError("rate_limits until is not a Date");
  }
  return found.until;
}

/** Never moves the instant earlier: LRCLIB's wait is per client, not per song. */
export async function raiseLrclibNotBefore(until: Date): Promise<void> {
  const collection = await rateLimits();
  const raise = () =>
    collection.updateOne({ _id: LRCLIB_NOT_BEFORE }, { $max: { until } }, { upsert: true });
  try {
    await raise();
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    await raise();
  }
}
