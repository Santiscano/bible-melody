// S-017: days and streak. Pure.
import { describe, expect, it } from "vitest";
import { dayKey, lastDays, streak } from "@/server/domain/progress";

const now = new Date(2026, 2, 2, 9); // 2 March 2026, local time
const days = (...back: number[]) =>
  new Set(back.map((n) => dayKey(new Date(2026, 2, 2 - n, 23, 59))));

describe("S-017 progress days", () => {
  it("AC3 lists the last days, oldest first, across a month change", () => {
    expect(lastDays(now, 4)).toEqual(["2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]);
  });
  it.each([
    [[], 0],
    [[0], 1],
    [[0, 1, 2], 3],
    [[1, 2], 2], // today is not over: the streak still stands
    [[2, 3], 0],
    [[0, 2, 3], 1],
  ])("AC2 reviews %j days ago make a streak of %i", (back, expected) => {
    expect(streak(days(...back), now)).toBe(expected);
  });
});
