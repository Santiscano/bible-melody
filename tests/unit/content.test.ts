import { describe, expect, it } from "vitest";
import { alignVerses, checkTimings, tokens } from "../../scripts/content/lib/align";
import { parseBsbChapter } from "../../scripts/content/lib/bsb";
import { validateTranslation } from "../../scripts/content/lib/translation";

// Invented sentences: scripture is never typed by hand in this repo (golden rule 4).
const file =
  "\uFEFFTitle line\t\r\nVerse\tBerean Standard Bible\r\nJohn 1:1\tThe small boat left early.\r\nJohn 1:2\t“Wait,” she said.\r\nJohn 11:1\tOther chapter.\r\n1 John 1:1\tOther book.\r\n";

describe("S-002 parse BSB", () => {
  it("AC1 keeps the source text untouched and builds refs", () => {
    expect(parseBsbChapter(file, "John", "JHN", 1, 2)).toEqual([
      { ref: "JHN.1.1", n: 1, textEn: "The small boat left early." },
      { ref: "JHN.1.2", n: 2, textEn: "“Wait,” she said." },
    ]);
  });
  it("AC3 fails naming the chapter when a verse is missing", () => {
    expect(() => parseBsbChapter(file, "John", "JHN", 1, 3)).toThrow(/JHN\.1.*expected 3.*found 2/);
    expect(() => parseBsbChapter(file.replace("1:2\t", "1:4\t"), "John", "JHN", 1, 2)).toThrow(
      /JHN\.1/,
    );
  });
});

const say = (text: string, from = 0, step = 400) =>
  text
    .split(" ")
    .map((w, i) => ({ text: w, startMs: from + i * step, endMs: from + i * step + 300 }));

describe("S-003 align", () => {
  const verses = [
    { ref: "JHN.1.1", textEn: "The small boat left early." },
    { ref: "JHN.1.2", textEn: "“Wait,” she said." },
  ];
  it("normalizes case, quotes and punctuation", () => {
    expect(tokens("“Don’t wait—go!”")).toEqual(["dont", "wait", "go"]);
  });
  it("AC1 skips the spoken heading and gives ordered, separate times", () => {
    const { timings } = alignVerses(
      verses,
      say("John chapter one the small boat left early wait she said"),
      5000,
    );
    expect(timings[0]).toMatchObject({ startMs: 1200, endMs: 3100, confidence: 1 });
    expect(timings[1]).toMatchObject({ startMs: 3200, endMs: 4300, confidence: 1 });
  });
  it("AC2 lowers confidence when words are not recognized and interpolates their time", () => {
    const { timings } = alignVerses(verses, say("the small boat left early hmm"), 5000);
    expect(timings[1].confidence).toBeLessThan(0.8);
    expect(timings[1].startMs).toBeGreaterThanOrEqual(timings[0].endMs);
    expect(timings[1].endMs).toBeGreaterThan(timings[1].startMs);
    expect(timings[1].endMs).toBeLessThanOrEqual(5000);
  });
  it("AC1 keeps the heading out of verse 1 when its first word is missed", () => {
    const { timings } = alignVerses(
      verses,
      say("John chapter one small boat left early wait she said"),
      5000,
    );
    expect(timings[0]).toMatchObject({ startMs: 1200, confidence: 0.5 });
  });
  it("AC1 never lets a verse start before the previous one ends", () => {
    const heard = say("the small boat left early wait she said");
    heard[4].endMs = 2200; // recognizer overlap
    const { timings } = alignVerses(verses, heard, 5000);
    expect(timings[1].startMs).toBe(2200);
  });
  it("AC2 reports unusable timings as errors and doubtful ones as warnings", () => {
    const good = { ref: "a", startMs: 0, endMs: 2000, confidence: 1, words: 5 };
    expect(checkTimings([good, { ...good, ref: "b", startMs: 2000, endMs: 4000 }])).toEqual({
      errors: [],
      warnings: [],
    });
    expect(
      checkTimings([good, { ...good, ref: "b", startMs: 1500, endMs: 4000 }]).errors,
    ).toHaveLength(1);
    expect(checkTimings([{ ...good, endMs: 0 }]).errors).toHaveLength(1);
    expect(checkTimings([{ ...good, confidence: 0.7 }]).warnings).toHaveLength(1);
    expect(checkTimings([{ ...good, endMs: 500 }]).warnings).toHaveLength(1);
  });
  it("AC3 lists every word that differs, but not the heading", () => {
    const { differences } = alignVerses(
      verses,
      say("John chapter one the big boat left early wait she said now"),
      6000,
    );
    expect(differences).toEqual([
      { ref: "JHN.1.1", expected: "small", heard: "big" },
      { ref: "JHN.1.2", expected: "", heard: "now" },
    ]);
  });
});

describe("S-004 AC2/AC3 translation validators", () => {
  const en = "The small boat left early.";
  const ok = {
    ref: "JHN.1.1",
    textEs: "El barco pequeño salió temprano.",
    phrasePairs: [
      { en: "The small boat", es: "El barco pequeño" },
      { en: "left early.", es: "salió temprano." },
    ],
  };
  const glossary = [{ en: "boat", es: ["barco", "barca"] }];
  it("accepts a faithful translation", () => {
    expect(validateTranslation(en, ok, glossary)).toEqual([]);
  });
  it("allows parentheses only when the English has them", () => {
    const t = {
      ref: "x",
      textEs: "Barco (que flota)",
      phrasePairs: [{ en: "Boat (which floats)", es: "Barco (que flota)" }],
    };
    expect(validateTranslation("Boat (which floats)", t, [])).toEqual([]);
  });
  it.each([
    ["english-reconstruction", { ...ok, phrasePairs: ok.phrasePairs.slice(0, 1) }],
    ["spanish-reconstruction", { ...ok, textEs: "El barco pequeño salió muy temprano." }],
    ["length-ratio", { ...ok, textEs: "El barco", phrasePairs: [{ en, es: "El barco" }] }],
    [
      "glossary",
      {
        ...ok,
        textEs: "El bote pequeño salió temprano.",
        phrasePairs: [{ en, es: "El bote pequeño salió temprano." }],
      },
    ],
    [
      "forbidden",
      {
        ...ok,
        textEs: "El barco pequeño salió (zarpó) temprano.",
        phrasePairs: [{ en, es: "El barco pequeño salió (zarpó) temprano." }],
      },
    ],
  ])("rejects %s", (rule, t) => {
    expect(validateTranslation(en, t, glossary)).toContain(rule);
  });
});
