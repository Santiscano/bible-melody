import type { Chapter, Version } from "@/schemas/content";

const provenance = {
  source: "fixture",
  version: "TEST",
  license: "invented text for tests",
  url: "https://example.com/",
  fetchedAt: new Date("2026-01-01T00:00:00Z"),
};

export const version: Version = {
  _id: "TEST",
  name: "Test Version",
  language: "en",
  license: "fixture",
  attribution: "Invented sentences for tests.",
  source: "https://example.com/",
};

const lines: [string, string, string, string, string][] = [
  [
    "The small boat left early.",
    "The small boat",
    "El barco pequeño",
    "left early.",
    "salió temprano.",
  ],
  [
    "A man waited by the water.",
    "A man waited",
    "Un hombre esperó",
    "by the water.",
    "junto al agua.",
  ],
  [
    "His friends brought warm bread.",
    "His friends brought",
    "Sus amigos trajeron",
    "warm bread.",
    "pan caliente.",
  ],
];

/** Sentences are invented: scripture never appears in the repository. */
export const chapter: Chapter = {
  _id: "TEST:JHN.1",
  versionId: "TEST",
  ref: "JHN.1",
  title: "Juan 1",
  audio: {
    url: "/api/audio/fixture.mp3",
    durationMs: 9000,
    narrator: "fixture",
    attribution: "Fixture audio.",
    provenance,
  },
  verses: lines.map(([textEn, en1, es1, en2, es2], i) => ({
    ref: `JHN.1.${i + 1}`,
    n: i + 1,
    textEn,
    textEs: `${es1} ${es2}`,
    phrasePairs: [
      { en: en1, es: es1 },
      { en: en2, es: es2 },
    ],
    startMs: 1000 + i * 2500,
    endMs: 3000 + i * 2500,
    timingMethod: "forced",
    timingConfidence: 1,
    translation: { method: "llm", model: "fixture", promptVersion: "v1", reviewed: false },
  })),
  provenance,
};
