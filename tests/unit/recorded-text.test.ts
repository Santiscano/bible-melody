import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { asRecorded, RecordedText } from "../../scripts/content/lib/recorded";

// Invented text: tests never carry Scripture.
const verses = [
  { ref: "JHN.1.1", n: 1, textEn: "The boat is small." },
  { ref: "JHN.1.2", n: 2, textEn: "The lake is calm." },
];
const reading = {
  published: "The lake is calm.",
  recorded: "The lake is very calm.",
  source: "The recording.",
};

describe("S-044 AC3: the text says what the recording says", () => {
  it("replaces only the verse that is read differently", () => {
    expect(asRecorded(verses, { "JHN.1.2": reading, "JHN.2.1": reading })).toEqual([
      verses[0],
      { ...verses[1], textEn: "The lake is very calm." },
    ]);
  });

  it("stops when the published text is no longer the one that was compared", () => {
    const changed = [{ ...verses[1], textEn: "The lake is still." }];
    expect(() => asRecorded(changed, { "JHN.1.2": reading })).toThrow(/JHN\.1\.2/);
  });

  it("keeps a source for every reading of the file", () => {
    const file = RecordedText.parse(
      JSON.parse(readFileSync("scripts/content/recorded-text.json", "utf8")),
    );
    for (const r of Object.values(file)) expect(r.recorded).not.toBe(r.published);
  });
});
