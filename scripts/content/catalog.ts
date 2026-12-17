/** Approved sources (licence verdicts: docs/stories/S-000-spike-content-sources.md). */
export const BSB = {
  version: {
    _id: "BSB",
    name: "Berean Standard Bible",
    language: "en",
    license: "Public domain",
    attribution:
      "The Holy Bible, Berean Standard Bible, BSB is produced in cooperation with Bible Hub, Discovery Bible, OpenBible.com, and the Berean Bible Translation Committee. This text of God's Word has been dedicated to the public domain.",
    source: "https://berean.bible/",
  },
  textUrl: "https://bereanbible.com/bsb.txt",
  audioBaseUrl: "https://openbible.com/audio/david/",
  narrator: "openbible.com/audio/david",
  audioAttribution:
    'Audio: Berean Standard Bible, grabación "david". Public domain. Source: OpenBible.com.',
  licenseUrl: "https://berean.bible/terms.htm",
} as const;

type ChapterSource = {
  bookName: string;
  bookCode: string;
  chapter: number;
  verses: number;
  titleEs: string;
  audioFile: string;
};

export const CHAPTERS: Record<string, ChapterSource> = {
  "JHN.1": {
    bookName: "John",
    bookCode: "JHN",
    chapter: 1,
    verses: 51,
    titleEs: "Juan 1",
    audioFile: "BSB_43_Jhn_001_D.mp3",
  },
};
