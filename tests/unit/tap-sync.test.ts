// S-046: the pure tap logic shared by the browser and the server. INVENTED lines only.
import { describe, expect, it } from "vitest";
import { loadTapSync } from "../helpers/paste";

const LINES = ["Lantern on the quiet shore", "Carry me where rivers run", "Rest beside the sea"];

describe("S-046 AC2 the pasted text is the text", () => {
  it("AC2 drops blank rows and keeps every other row, in order, repeats included", async () => {
    const { lyricLines } = await loadTapSync();
    const text = `\r\n  ${LINES[0]}  \r\n\r\n   \n${LINES[1]}\n\t\n${LINES[0]}\n`;
    expect(lyricLines(text)).toEqual([LINES[0], LINES[1], LINES[0]]);
  });
  it("AC2 does not change words, punctuation, inner spaces or headings", async () => {
    const { lyricLines } = await loadTapSync();
    const rows = ["[Coro]", "Oh,  lantern — don't   fade (don't fade)!", "SING it again..."];
    expect(lyricLines(rows.join("\n"))).toEqual(rows);
  });
  it("AC2 text with only blank rows has no lines", async () => {
    const { lyricLines } = await loadTapSync();
    expect(lyricLines("\n  \r\n\t\n")).toEqual([]);
  });
  it.each([
    ["nothing changed", LINES, [1000, 2000, 3000]],
    ["the second line changed", [LINES[0], "Other words", LINES[2]], [1000]],
    ["the first line changed", ["Other words", LINES[1], LINES[2]], []],
    ["a line was added at the end", [...LINES, "One more"], [1000, 2000, 3000]],
    ["a line was inserted at the start", ["One more", ...LINES], []],
    ["the last line was removed", LINES.slice(0, 2), [1000, 2000]],
  ])("AC2 keeps the times up to the first changed line: %s", async (_n, edited, kept) => {
    const { keepMatching } = await loadTapSync();
    expect(keepMatching([1000, 2000, 3000], LINES, edited)).toEqual(kept);
  });
});

describe("S-046 AC3 tapping", () => {
  it("AC3 adds the rounded video time as the start of the next line", async () => {
    const { tap } = await loadTapSync();
    expect(tap([], 3, 5000.4, 60_000)).toEqual([5000]);
    expect(tap([5000], 3, 9499.6, 60_000)).toEqual([5000, 9500]);
    expect(tap([], 3, 0, 60_000)).toEqual([0]);
  });
  it("AC3 does not change the list it was given", async () => {
    const { tap } = await loadTapSync();
    const starts = [5000];
    tap(starts, 3, 9500, 60_000);
    expect(starts).toEqual([5000]);
  });
  it.each([
    ["every line already has a time", [1000, 2000, 3000], 4000],
    ["the time equals the last one", [1000, 2000], 2000],
    ["the time is before the last one", [1000, 2000], 1500],
    ["the video is over", [1000, 2000], 60_000],
    ["the time is past the end", [1000, 2000], 61_000],
  ])("AC3 AC6 ignores a tap when %s", async (_n, starts, time) => {
    const { tap } = await loadTapSync();
    expect(tap(starts, 3, time, 60_000)).toEqual(starts);
  });
});

describe("S-046 AC4 correcting", () => {
  it("AC4 redo from a line clears it and the ones after, keeping the ones before", async () => {
    const { redoFrom } = await loadTapSync();
    expect(redoFrom([1000, 2000, 3000], 1)).toEqual([1000]);
    expect(redoFrom([1000, 2000, 3000], 0)).toEqual([]);
    expect(redoFrom([1000, 2000, 3000], 2)).toEqual([1000, 2000]);
  });
  it("AC4 the video goes back 3 seconds before the cleared time, never below 0", async () => {
    const { rewindTo } = await loadTapSync();
    expect(rewindTo(14_000)).toBe(11_000);
    expect(rewindTo(2000)).toBe(0);
    expect(rewindTo(0)).toBe(0);
  });
});

describe("S-046 AC1 AC5 timed lines", () => {
  it("AC1 each line ends where the next starts; the last one lasts 4 seconds", async () => {
    const { timedLines } = await loadTapSync();
    expect(timedLines(LINES, [5000, 9500, 30_000], 60_000)).toEqual([
      { idx: 0, startMs: 5000, endMs: 9500, textEn: LINES[0] },
      { idx: 1, startMs: 9500, endMs: 30_000, textEn: LINES[1] },
      { idx: 2, startMs: 30_000, endMs: 34_000, textEn: LINES[2] },
    ]);
  });
  it("AC1 the last line ends with the video when that comes first", async () => {
    const { timedLines } = await loadTapSync();
    expect(timedLines(LINES, [5000, 9500, 30_000], 31_200).at(-1)?.endMs).toBe(31_200);
  });
});
