// S-013 AC2 AC3: which lines one lyric card holds. Pure. Lyrics are INVENTED.
import { describe, expect, it } from "vitest";
import { lyricUnits, unitOfLine } from "@/lib/lyric-units";

const lines = (...texts: (string | [string, number])[]) => {
  let at = 0;
  return texts.map((t, idx) => {
    const [textEn, gap] = typeof t === "string" ? [t, 0] : t;
    const startMs = at + gap;
    at = startMs + 2000;
    return { idx, startMs, endMs: at, textEn };
  });
};
const shape = (all: ReturnType<typeof lines>) => lyricUnits(all).map((u) => [u.key, u.lines]);

describe("S-013 lyricUnits", () => {
  it("AC2 a line of four words or more is its own card", () => {
    expect(shape(lines("Rest beside the sea", "Hold the morning light"))).toEqual([
      [0, [0]],
      [1, [1]],
    ]);
  });
  it("AC2 short lines join the next until there are four words", () => {
    const all = lines("Oh my", "sweet", "river home", "Hold the morning light");
    expect(shape(all)).toEqual([
      [0, [0, 1, 2]],
      [3, [3]],
    ]);
    expect(lyricUnits(all)[0]).toMatchObject({ startMs: 0, endMs: 6000 });
  });
  it("AC2 a short line before a long silence, or at the end, stays alone", () => {
    expect(shape(lines("Oh my", ["river home again now", 3001], "Amen"))).toEqual([
      [0, [0]],
      [1, [1]],
      [2, [2]],
    ]);
  });
  it("AC3 repeated words share the key and the times of the first appearance", () => {
    const all = lines("Rest beside the sea", "Hold the morning light", "rest beside, the SEA!");
    const units = lyricUnits(all);
    expect(units.map((u) => u.key)).toEqual([0, 1, 0]);
    expect(unitOfLine(units, 2)).toMatchObject({ key: 0, startMs: 0, lines: [0] });
    expect(unitOfLine(units, 9)).toBeUndefined();
  });
});
