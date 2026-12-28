// S-015 S-016: moving verses, reviewing Spanish, and keeping both on a new publication. Pure.
import { describe, expect, it } from "vitest";
import {
  keepChapterCorrections,
  keepSongCorrections,
  moveVerse,
  reviewTranslation,
} from "@/server/domain/corrections";
import type { Chapter, Verse } from "@/schemas/content";
import { chapter, song } from "../helpers/fixtures";

const { verses } = chapter; // 1000-3000, 3500-5500, 6000-8000
const spans = (all: Verse[] | null) => all?.map((v) => [v.startMs, v.endMs]);
const move = (all: Verse[], i: number, startMs: number, endMs: number) =>
  moveVerse(all, i, { startMs, endMs }, 9000);

describe("S-015 moveVerse", () => {
  it("AC2 moves one verse inside its silences and marks it as corrected by hand", () => {
    const next = move(verses, 1, 3400, 5600)!;
    expect(spans(next)).toEqual([
      [1000, 3000],
      [3400, 5600],
      [6000, 8000],
    ]);
    expect(next.map((v) => v.timingMethod)).toEqual(["forced", "manual", "forced"]);
  });
  it("AC3 pushes the neighbours it overlaps", () => {
    expect(spans(move(verses, 1, 2900, 6200))).toEqual([
      [1000, 2900],
      [2900, 6200],
      [6200, 8000],
    ]);
  });
  it("AC3 a boundary shared by two verses moves for both, in either direction", () => {
    const joined = verses.map((v, i) => (i === 0 ? { ...v, endMs: 3500 } : v));
    expect(spans(move(joined, 1, 3700, 5500))).toEqual([
      [1000, 3700],
      [3700, 5500],
      [6000, 8000],
    ]);
    expect(spans(move(joined, 0, 1000, 3300))).toEqual([
      [1000, 3300],
      [3300, 5500],
      [6000, 8000],
    ]);
  });
  it.each([
    ["itself too short", 1, 3500, 3799],
    ["a neighbour too short", 1, 1200, 5500],
    ["past the neighbour", 1, 500, 5500],
    ["past the end of the recording", 2, 6000, 9001],
    ["before the recording", 0, -1, 3000],
  ])("AC4 refuses a verse %s", (_name, i, startMs, endMs) => {
    expect(move(verses, i, startMs, endMs)).toBeNull();
  });
});

describe("S-016 reviewTranslation", () => {
  const now = new Date("2026-01-10T12:00:00Z");
  const [verse] = verses;
  it("AC2 approving changes nothing but the mark", () => {
    expect(reviewTranslation(verse, ["El barco pequeño", "salió temprano."], [], now)).toEqual({
      ok: true,
      value: {
        textEs: verse.textEs,
        phrasePairs: verse.phrasePairs,
        translation: { ...verse.translation, reviewed: true },
      },
    });
  });
  it("AC3 a correction rebuilds the text from its phrases and is marked as manual", () => {
    expect(
      reviewTranslation(verse, ["La barca pequeña", "salió temprano."], [], now),
    ).toMatchObject({
      ok: true,
      value: {
        textEs: "La barca pequeña salió temprano.",
        phrasePairs: [
          { en: "The small boat", es: "La barca pequeña" },
          { en: "left early.", es: "salió temprano." },
        ],
        translation: { method: "manual", reviewed: true, translatedAt: now },
      },
    });
  });
  it.each([
    [["La barca (es decir, un bote)", "salió."], "forbidden"],
    [["La", "vio."], "length-ratio"],
    [["La barca pequeña", "salió temprano."], "glossary"],
    [["Solo una frase"], "missing"],
  ])("AC4 refuses %j: %s", (spanish, rule) => {
    const result = reviewTranslation(verse, spanish, [{ en: "boat", es: ["barco"] }], now);
    expect(result).toEqual({ ok: false, problems: expect.arrayContaining([rule]) });
  });
});

describe("S-015 AC5, S-016 AC5 corrections survive a new publication", () => {
  const fixed = { startMs: 3400, timingMethod: "manual" as const };
  const spanish = {
    textEs: "Corregido",
    phrasePairs: [{ en: "x", es: "Corregido" }],
    translation: { ...verses[1].translation, reviewed: true },
  };
  const stored: Chapter = {
    ...chapter,
    verses: verses.map((v, i) => (i === 1 ? { ...v, ...fixed, ...spanish } : v)),
  };
  it("keeps corrected times and Spanish, and takes the rest", () => {
    const incoming = {
      ...chapter,
      title: "New",
      verses: verses.map((v, i) => (i === 0 ? { ...v, textEs: "Nuevo" } : v)),
    };
    const merged = keepChapterCorrections(stored, incoming);
    expect(merged.title).toBe("New");
    expect(merged.verses[0].textEs).toBe("Nuevo");
    expect(merged.verses[1]).toMatchObject({ ...fixed, ...spanish });
  });
  it("another recording discards the times and keeps the Spanish", () => {
    const audio = { ...chapter.audio, durationMs: 9500 };
    const [, second] = keepChapterCorrections(stored, { ...chapter, audio }).verses;
    expect(second).toMatchObject({ startMs: 3500, timingMethod: "forced", textEs: "Corregido" });
  });
  it("new English discards both for that verse", () => {
    const incoming = {
      ...chapter,
      verses: verses.map((v, i) => (i === 1 ? { ...v, textEn: "Other words." } : v)),
    };
    expect(keepChapterCorrections(stored, incoming)).toEqual(incoming);
  });
  it("without corrections, or without a stored chapter, the new one wins", () => {
    const incoming = { ...chapter, verses: verses.map((v) => ({ ...v, endMs: v.endMs + 10 })) };
    expect(keepChapterCorrections(chapter, incoming)).toEqual(incoming);
    expect(keepChapterCorrections(null, incoming)).toEqual(incoming);
  });
  it("a song keeps reviewed Spanish by its English, wherever the line is now", () => {
    const [a, b, c] = song.lines;
    const before = { ...song, lines: [{ ...a, ...spanish }, b, c] };
    const after = keepSongCorrections(before, {
      ...song,
      lines: [b, { ...a, idx: 1 }, { ...a, idx: 2 }],
    });
    expect(after.lines.map((l) => l.textEs)).toEqual([b.textEs, "Corregido", "Corregido"]);
    expect(keepSongCorrections(null, song)).toEqual(song);
  });
});
