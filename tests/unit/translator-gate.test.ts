// S-035 T1 (AC8): serial queue with >= 6 s between calls, and the Pacific-day arithmetic that
// the daily cap and the "daily quota" wait depend on. Pure: no database.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadGate } from "../helpers/gemini-fake";

describe("S-035 AC8 serial queue with a minimum gap", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(async () => {
    vi.useRealTimers();
    (await loadGate()).resetTranslatorGateForTests();
  });

  it("AC8 the gap between two Gemini calls is 6 seconds", async () => {
    expect((await loadGate()).GAP_MS).toBe(6000);
  });
  it("AC8 two concurrent asks run one at a time, the second starting at least 6 s after the first", async () => {
    const { translatorGate, resetTranslatorGateForTests } = await loadGate();
    resetTranslatorGateForTests(); // default gap
    const starts: number[] = [];
    let running = 0;
    let maxRunning = 0;
    const task = async () => {
      starts.push(Date.now());
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((r) => setTimeout(r, 100));
      running -= 1;
    };
    const done = Promise.all([translatorGate.run(task), translatorGate.run(task)]);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(starts).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2_000);
    await done;
    expect(starts).toHaveLength(2);
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(6000);
    expect(maxRunning).toBe(1);
  });
  it("AC8 a failing task does not block the queue", async () => {
    const { translatorGate, resetTranslatorGateForTests } = await loadGate();
    resetTranslatorGateForTests({ gapMs: 0 });
    await expect(translatorGate.run(async () => Promise.reject(new Error("x")))).rejects.toThrow();
    await expect(translatorGate.run(async () => 7)).resolves.toBe(7);
  });
});

describe("S-035 AC8 the Pacific-time day of the daily cap", () => {
  it.each([
    ["2026-12-19T07:59:59.999Z", "2026-12-18"],
    ["2026-12-19T08:00:00.000Z", "2026-12-19"],
    ["2026-12-19T20:00:00.000Z", "2026-12-19"],
    ["2026-07-01T06:59:59.999Z", "2026-06-30"], // daylight saving: UTC-7
    ["2026-07-01T07:00:00.000Z", "2026-07-01"],
  ])("AC8 %s is the Pacific day %s", async (iso, day) => {
    expect((await loadGate()).pacificDay(new Date(iso))).toBe(day);
  });
  it.each([
    ["2026-12-19T20:00:00.000Z", "2026-12-20T08:00:00.000Z"],
    ["2026-12-19T07:59:00.000Z", "2026-12-19T08:00:00.000Z"],
    ["2026-07-01T12:00:00.000Z", "2026-07-02T07:00:00.000Z"],
  ])("AC4 the next Pacific midnight after %s is %s", async (from, next) => {
    expect((await loadGate()).nextPacificMidnight(new Date(from)).toISOString()).toBe(next);
  });
});
