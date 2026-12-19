import { describe, expect, it } from "vitest";
import {
  clipBounds,
  currentVerseIndex,
  formatClock,
  formatInterval,
  splitPhrases,
} from "@/lib/sync";

const verses = [
  { startMs: 1000, endMs: 2900 },
  { startMs: 3000, endMs: 4900 },
  { startMs: 5500, endMs: 7000 },
];

describe("S-005 AC1 current verse", () => {
  it.each([
    [0, -1, -1],
    [999, -1, -1],
    [1000, -1, 0],
    [2950, 0, 0],
    [3000, -1, 1],
    [5200, 1, 1],
    [99999, 2, 2],
  ])("at %i ms (previous %i) is verse %i", (t, prev, expected) => {
    expect(currentVerseIndex(verses, t, prev)).toBe(expected);
  });

  it("keeps the previous verse within 50 ms of a boundary to avoid flicker", () => {
    expect(currentVerseIndex(verses, 2970, 1)).toBe(1);
    expect(currentVerseIndex(verses, 2940, 1)).toBe(0);
  });
});

describe("S-005 AC3 clip bounds", () => {
  it("pads 150 ms before and 250 ms after, clamped to the neighbours", () => {
    expect(clipBounds(verses, 0)).toEqual({ startMs: 850, endMs: 2920 });
    expect(clipBounds(verses, 1)).toEqual({ startMs: 2900, endMs: 5150 });
    expect(clipBounds(verses, 2)).toEqual({ startMs: 5350, endMs: 7250 });
  });
  it("S-019 AC1 stops short of the next verse, but never cuts its own last word", () => {
    const close = [
      { startMs: 0, endMs: 1000 },
      { startMs: 1030, endMs: 2000 },
    ];
    expect(clipBounds(close, 0).endMs).toBe(1000);
    expect(clipBounds([close[0], { startMs: 1200, endMs: 2000 }], 0).endMs).toBe(1120);
  });
  it("never starts before zero", () => {
    expect(clipBounds([{ startMs: 50, endMs: 900 }], 0).startMs).toBe(0);
  });
});

describe("splitPhrases", () => {
  it("keeps the exact characters between phrases", () => {
    const parts = splitPhrases("He left—early. Then rain.", ["He left—", "early.", "Then rain."]);
    expect(parts).toEqual([
      { text: "He left—", after: "" },
      { text: "early.", after: " " },
      { text: "Then rain.", after: "" },
    ]);
  });
  it("returns null when the phrases are not in the text", () => {
    expect(splitPhrases("He left.", ["She left."])).toBeNull();
  });
});

describe("S-009 interval labels", () => {
  it.each([
    [1, "1 min"],
    [10, "10 min"],
    [120, "2 h"],
    [1440, "1 día"],
    [2 * 1440, "2 días"],
    [60 * 1440, "2 meses"],
    [30 * 1440, "1 mes"],
    [400 * 1440, "1 año"],
  ])("%i minutes is %s", (m, label) => expect(formatInterval(m)).toBe(label));
});

describe("formatClock", () => {
  it.each([
    [0, "0:00"],
    [3600, "0:03"],
    [65_400, "1:05"],
    [3_725_000, "1:02:05"],
    [-50, "0:00"],
  ])("%i ms reads %s", (ms, text) => expect(formatClock(ms)).toBe(text));
});
