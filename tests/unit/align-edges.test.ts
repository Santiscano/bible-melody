import { describe, expect, it } from "vitest";
import { alignVerses } from "../../scripts/content/lib/align";

// Invented text: tests never carry Scripture.
const hear = (...words: [string, number, number][]) =>
  words.map(([text, startMs, endMs]) => ({ text, startMs, endMs }));

describe("S-044 AC1: verse limits", () => {
  it("ignores a word marked long after the ones that follow it", () => {
    const verses = [
      { ref: "A.1", textEn: "Boats and nets" },
      { ref: "A.2", textEn: "Two men came" },
    ];
    const { timings } = alignVerses(
      verses,
      hear(
        ["Boats", 1000, 1400],
        ["and", 1400, 1600],
        ["You", 9000, 9000],
        ["two", 3000, 3300],
        ["men", 3300, 3600],
        ["came", 3600, 4000],
      ),
      10_000,
    );
    expect(timings[1]).toMatchObject({ startMs: 3000, endMs: 4000 });
  });

  it("starts a verse at its first word when two words are heard as one", () => {
    const verses = [
      { ref: "A.1", textEn: "The lamp went out" },
      { ref: "A.2", textEn: "Some time later" },
    ];
    const { timings } = alignVerses(
      verses,
      hear(
        ["The", 1000, 1200],
        ["lamp", 1200, 1500],
        ["went", 1500, 1800],
        ["out", 1800, 1900],
        ["Sometime", 4000, 4600],
        ["later", 4600, 5000],
      ),
      10_000,
    );
    expect(timings[1]).toMatchObject({ startMs: 4000, endMs: 5000 });
  });
});
