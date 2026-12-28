/** `YYYY-MM-DD` of a date on the server's clock, the same day `startOfDay` uses for the queue. */
export function dayKey(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** The last `count` days, oldest first, today included. */
export function lastDays(now: Date, count: number): string[] {
  return Array.from({ length: count }, (_, i) =>
    dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - (count - 1 - i))),
  );
}

/** Days in a row with a review, ending today, or yesterday while today has none yet. */
export function streak(days: ReadonlySet<string>, now: Date): number {
  const at = (back: number) =>
    dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back));
  let back = days.has(at(0)) ? 0 : 1;
  let count = 0;
  while (days.has(at(back++))) count++;
  return count;
}
