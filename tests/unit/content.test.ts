import { describe, expect, it } from "vitest";
import { alignVerses, checkTimings, snapToSilence, tokens } from "../../scripts/content/lib/align";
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
  it("AC1 a word whose end was heard far too late does not swallow the next verse", () => {
    const heard = say("the small boat left early wait she said");
    heard[4].endMs = 3500;
    heard.splice(5, 0, { text: '."', startMs: 3500, endMs: 3500 }); // stray punctuation
    const { timings } = alignVerses(verses, heard, 5000);
    expect(timings[0].endMs).toBe(2000);
    expect(timings[1]).toMatchObject({ startMs: 2000, confidence: 1 });
  });
  it("AC1 never lets a verse start before the previous one ends", () => {
    const heard = say("the small boat left early wait she said");
    heard[5].startMs = 1500; // out of order: the last word of verse 1 goes from 1600 to 1900
    const { timings } = alignVerses(verses, heard, 5000);
    expect(timings[1].startMs).toBe(1900);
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

describe("S-019 AC1 verse limits follow the real silences", () => {
  /** One loudness value per 10 ms: -20 dB of speech, -90 dB inside the given silences. */
  const levels = (lengthMs: number, ...silences: [number, number][]): number[] =>
    Array.from({ length: lengthMs / 10 }, (_, i) =>
      silences.some(([from, to]) => i * 10 >= from && i * 10 < to) ? -90 : -20,
    );
  const timing = (ref: string, startMs: number, endMs: number) => ({
    ref,
    startMs,
    endMs,
    confidence: 1,
  });
  const two = [timing("a", 900, 3000), timing("b", 3100, 5000)];

  it("moves a late start back to the first sound, and the previous end to the last one", () => {
    const heard = levels(6000, [0, 800], [2500, 2950], [4900, 6000]);
    expect(snapToSilence(two, heard)).toEqual([timing("a", 800, 2500), timing("b", 2950, 4900)]);
  });
  it("prefers the pause between verses to a short one inside a verse", () => {
    const heard = levels(6000, [0, 800], [2000, 2750], [3180, 3400], [4900, 6000]);
    const [a, b] = snapToSilence(two, heard);
    expect([a.endMs, b.startMs]).toEqual([2000, 2750]);
  });
  it.each<[string, [number, number][], number]>([
    [
      "a longer pause far before",
      [
        [2200, 2620],
        [2800, 2950],
      ],
      2950,
    ],
    [
      "a nearer but tiny one",
      [
        [2000, 2750],
        [2860, 2950],
      ],
      2750,
    ],
  ])("is not misled by %s", (_, pauses, expected) => {
    const heard = levels(6000, [0, 800], ...pauses, [4900, 6000]);
    expect(snapToSilence(two, heard)[1].startMs).toBe(expected);
  });
  it("does not take the gap inside a word for a pause", () => {
    const [a, b] = snapToSilence(two, levels(6000, [0, 800], [2920, 2960], [4900, 6000]));
    expect([a.endMs, b.startMs]).toEqual([2920, 2920]);
  });
  it("does not search inside the first word when the narrator does not pause", () => {
    const heard = levels(6000, [0, 800], [4900, 6000]);
    heard[290] = -35; // between the words
    heard[306] = -40; // inside the first word, which is marked late, at 3100
    expect(snapToSilence(two, heard)[1].startMs).toBe(2900);
  });
  it("never ends the last verse after the recording", () => {
    const late = [two[0], timing("b", 3100, 6080)];
    expect(snapToSilence(late, levels(6000, [0, 800], [2500, 2950]))[1].endMs).toBe(6000);
    expect(snapToSilence(late, levels(6000, [2500, 2950], [5700, 6000]))[1].endMs).toBe(5700);
  });
  it("ignores a pause that comes after the first word of the verse", () => {
    const heard = levels(6000, [0, 800], [3300, 3900], [4900, 6000]);
    const [a, b] = snapToSilence(two, heard);
    expect(b.startMs).toBeLessThanOrEqual(3100);
    expect(a.endMs).toBe(b.startMs);
  });
  it("uses the quietest moment when the narrator does not pause", () => {
    const heard = levels(6000, [0, 800], [4900, 6000]);
    heard[296] = -35;
    const [a, b] = snapToSilence(two, heard);
    expect([a.endMs, b.startMs]).toEqual([2960, 2960]);
  });
});

describe("S-019 AC3 verses the source omits", () => {
  const file = "John 5:1\tOne.\nJohn 5:2\t\nJohn 5:3\tThree.\n";
  it("skips a declared omission and keeps the numbering", () => {
    const verses = parseBsbChapter(file, "John", "JHN", 5, 3, [2]);
    expect(verses.map((v) => v.ref)).toEqual(["JHN.5.1", "JHN.5.3"]);
  });
  it("still fails on an empty verse nobody declared, or one declared by mistake", () => {
    expect(() => parseBsbChapter(file, "John", "JHN", 5, 3)).toThrow(/incomplete/);
    expect(() => parseBsbChapter(file, "John", "JHN", 5, 3, [2, 3])).toThrow(/incomplete/);
  });
});

describe("S-020 glossary idioms", () => {
  const terms = [
    { en: "Word", es: ["Palabra"] },
    { en: "sent word", es: ["enviaron un mensaje"] },
  ];
  const broken = (en: string, es: string) =>
    validateTranslation(en, { ref: "a", textEs: es, phrasePairs: [{ en, es }] }, terms);
  it("lets a longer entry replace the shorter one inside it", () => {
    expect(broken("They sent word to him.", "Le enviaron un mensaje.")).toEqual([]);
    expect(broken("They sent word to him.", "Le avisaron muy pronto.")).toEqual(["glossary"]);
  });
  it("keeps the rule for the short entry everywhere else", () => {
    expect(broken("He kept the word.", "Guardó el mensaje.")).toEqual(["glossary"]);
    expect(broken("They sent word of the Word.", "Le enviaron un mensaje de ella.")).toEqual([
      "glossary",
    ]);
  });
});
