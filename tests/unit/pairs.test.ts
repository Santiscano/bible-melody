import { describe, expect, it } from "vitest";
import { formatDump, parseSpanish, splitSegments } from "../../scripts/content/lib/pairs";

// Invented sentences: scripture is never typed by hand in this repo (golden rule 4).
const verses = [
  { ref: "JHN.1.1", n: 1, textEn: "The boat left early. Where did it go?" },
  { ref: "JHN.1.2", n: 2, textEn: "He said, “Wait here”; then he ran: fast!" },
];

describe("splitSegments", () => {
  it("cuts after sentence punctuation, keeping closing quotes with the sentence", () => {
    expect(splitSegments(verses[0].textEn)).toEqual(["The boat left early.", "Where did it go?"]);
    expect(splitSegments(verses[1].textEn)).toEqual([
      "He said, “Wait here”;",
      "then he ran:",
      "fast!",
    ]);
  });
});

describe("formatDump", () => {
  it("prints each verse number followed by its numbered segments", () => {
    expect(formatDump(verses.slice(0, 1))).toBe("#1\nThe boat left early.\nWhere did it go?\n");
  });
});

describe("parseSpanish", () => {
  it("pairs one Spanish line with each English segment and joins textEs", () => {
    const [t] = parseSpanish("#1\nLa barca salió temprano.\n¿Adónde fue?\n", verses.slice(0, 1));
    expect(t).toEqual({
      ref: "JHN.1.1",
      textEs: "La barca salió temprano. ¿Adónde fue?",
      phrasePairs: [
        { en: "The boat left early.", es: "La barca salió temprano." },
        { en: "Where did it go?", es: "¿Adónde fue?" },
      ],
    });
  });

  it("merges a segment into the previous pair when its line is ^", () => {
    const [t] = parseSpanish("#1\nLa barca salió temprano; ¿adónde fue?\n^\n", verses.slice(0, 1));
    expect(t.phrasePairs).toEqual([
      {
        en: "The boat left early. Where did it go?",
        es: "La barca salió temprano; ¿adónde fue?",
      },
    ]);
  });

  it("accepts explicit 'english || spanish' lines instead of the automatic split", () => {
    const [t] = parseSpanish(
      "#1\nThe boat left early. || La barca salió\nWhere did it go? || temprano. ¿Adónde fue?\n",
      verses.slice(0, 1),
    );
    expect(t.phrasePairs[1]).toEqual({ en: "Where did it go?", es: "temprano. ¿Adónde fue?" });
  });

  it("fails naming the verse when the line count does not match the segments", () => {
    expect(() => parseSpanish("#1\nSolo una línea.\n", verses.slice(0, 1))).toThrow(
      "JHN.1.1: 1 Spanish lines for 2 English segments",
    );
  });

  it("fails when ^ is on the first segment or an explicit line has an empty side", () => {
    expect(() => parseSpanish("#1\n^\nB.\n", verses.slice(0, 1))).toThrow(
      "JHN.1.1: ^ on the first segment",
    );
    expect(() => parseSpanish("#1\nThe boat left early. || \n", verses.slice(0, 1))).toThrow(
      "JHN.1.1: bad explicit line",
    );
  });

  it("fails when a verse of the chapter has no Spanish block", () => {
    expect(() => parseSpanish("#1\nA.\nB.\n", verses)).toThrow("JHN.1.2: missing");
  });
});
