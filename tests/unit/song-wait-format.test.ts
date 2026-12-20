// S-037 AC3: the CLI says how long to wait, in a human unit.
import { describe, expect, it } from "vitest";
import { formatWait } from "../../scripts/content/lib/songs";

describe("S-037 AC3 formatWait", () => {
  it.each([
    [1, "1 s"],
    [999, "1 s"],
    [1000, "1 s"],
    [1001, "2 s"],
    [45_000, "45 s"],
    [59_000, "59 s"],
    [59_001, "1 min"],
    [60_000, "1 min"],
    [125_000, "2 min 5 s"],
    [3_599_000, "59 min 59 s"],
    [3_600_000, "1 h"],
    [3_780_000, "1 h 3 min"],
  ])("AC3 %i ms -> %s (rounds up to whole seconds)", (ms, text) => {
    expect(formatWait(ms)).toBe(text);
  });
  it("AC3 never says 0 s, even for zero or negative time left", () => {
    expect(formatWait(0)).toBe("1 s");
    expect(formatWait(-500)).toBe("1 s");
  });
});
