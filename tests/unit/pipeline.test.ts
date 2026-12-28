import { describe, expect, it } from "vitest";
import { chapterSource } from "../../scripts/content/catalog";
import { translateVerses, type Ask } from "../../scripts/content/lib/translate";

// Invented sentences: scripture is never typed by hand in this repo (golden rule 4).
const verses = [
  { ref: "JHN.1.1", n: 1, textEn: "The small boat left early." },
  { ref: "JHN.1.2", n: 2, textEn: "His friends brought warm bread." },
  { ref: "JHN.1.3", n: 3, textEn: "Wait for the light." },
];
const good: Record<string, string> = {
  "JHN.1.1": "La pequeña barca salió temprano.",
  "JHN.1.2": "Sus amigos trajeron pan caliente.",
  "JHN.1.3": "Espera a que llegue la luz.",
};
const pair = (ref: string, es = good[ref]) => {
  const en = verses.find((v) => v.ref === ref)!.textEn;
  return { ref, textEs: es, phrasePairs: [{ en, es }] };
};
const usage = { inputTokens: 100, outputTokens: 50, costUsd: 0.01 };

describe("S-023 catalog", () => {
  it("knows every book, its Spanish title and its recording", () => {
    expect(chapterSource("JHN.3")).toMatchObject({
      bookName: "John",
      titleEs: "Juan 3",
      bookTitleEs: "Juan",
      audioFile: "BSB_43_Jhn_003_D.mp3",
    });
    expect(chapterSource("PSA.119")).toMatchObject({
      bookName: "Psalm",
      titleEs: "Salmo 119",
      bookTitleEs: "Salmos",
      audioFile: "BSB_19_Psa_119_D.mp3",
    });
    expect(chapterSource("1CO.2")).toMatchObject({
      bookName: "1 Corinthians",
      titleEs: "1 Corintios 2",
    });
    expect(chapterSource("XXX.1")).toBeNull();
    expect(chapterSource("JHN.0")).toBeNull();
    expect(chapterSource("JHN")).toBeNull();
  });
  it("S-041 AC3 names the audio of numbered books as the provider does", () => {
    expect(chapterSource("1CO.1")?.audioFile).toBe("BSB_46_1Co_001_D.mp3");
    expect(chapterSource("2CO.13")?.audioFile).toBe("BSB_47_2Co_013_D.mp3");
  });
  it("S-042 AC2 names the audio of Titus as the provider does", () => {
    expect(chapterSource("TIT.1")?.audioFile).toBe("BSB_56_Tts_001_D.mp3");
  });
});

describe("S-023 translate", () => {
  it("keeps valid answers and asks once more only for the verses that broke a rule", async () => {
    const calls: { refs: string[]; feedback: string[] }[] = [];
    const ask: Ask = async (batch, feedback) => {
      calls.push({ refs: batch.map((v) => v.ref), feedback });
      return {
        model: "test-model",
        usage,
        translations: batch.map((v) =>
          v.ref === "JHN.1.2" && calls.length === 1 ? pair(v.ref, "Pan.") : pair(v.ref),
        ),
      };
    };
    const result = await translateVerses(verses, [], ask);
    expect(result.failures).toEqual([]);
    expect(result.translations.map((t) => t.ref)).toEqual(["JHN.1.1", "JHN.1.2", "JHN.1.3"]);
    expect(calls).toHaveLength(2);
    expect(calls[1].refs).toEqual(["JHN.1.2"]);
    expect(calls[1].feedback.join(" ")).toMatch(/JHN\.1\.2.*length-ratio/);
    expect(result.costUsd).toBeCloseTo(0.02);
    expect(result.model).toBe("test-model");
  });

  it("reports what still fails, including verses the answer left out or invented", async () => {
    const ask: Ask = async (batch) => ({
      model: "test-model",
      usage,
      translations: [
        ...batch.filter((v) => v.ref !== "JHN.1.3").map((v) => pair(v.ref)),
        { ...pair("JHN.1.1"), ref: "JHN.9.9" },
      ],
    });
    const result = await translateVerses(verses, [], ask);
    expect(result.translations.map((t) => t.ref)).toEqual(["JHN.1.1", "JHN.1.2"]);
    expect(result.failures).toEqual([{ ref: "JHN.1.3", problems: ["missing"] }]);
  });

  it("checks that the phrases can be found in the text the Reader shows", async () => {
    const ask: Ask = async (batch) => ({
      model: "test-model",
      usage,
      translations: batch.map((v) => ({
        ...pair(v.ref),
        phrasePairs: [{ en: v.textEn, es: good[v.ref].replace(".", " ya.") }],
      })),
    });
    const result = await translateVerses(verses.slice(0, 1), [], ask);
    expect(result.failures[0].problems).toContain("split-es");
  });

  it("sends long chapters in parts", async () => {
    const many = Array.from({ length: 65 }, (_, i) => ({
      ...verses[0],
      ref: `JHN.1.${i + 1}`,
      n: i + 1,
    }));
    const sizes: number[] = [];
    const ask: Ask = async (batch) => {
      sizes.push(batch.length);
      return {
        model: "m",
        usage,
        translations: batch.map((v) => ({ ...pair("JHN.1.1"), ref: v.ref })),
      };
    };
    await translateVerses(many, [], ask);
    expect(sizes).toEqual([30, 30, 5]);
  });
});
