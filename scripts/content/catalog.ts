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
  omitted: readonly number[];
  titleEs: string;
  audioFile: string;
};

/** Verses per chapter of John: ingestion fails if the source has a different number. */
const JOHN_VERSES = [
  51, 25, 36, 54, 47, 71, 53, 59, 41, 42, 57, 50, 38, 31, 27, 33, 26, 40, 42, 31, 25,
];

/** The BSB leaves John 5:4 empty, as the oldest manuscripts do not have it. */
const JOHN_OMITTED: Record<number, number[]> = { 5: [4] };

export const CHAPTERS: Record<string, ChapterSource> = Object.fromEntries(
  JOHN_VERSES.map((verses, i) => {
    const chapter = i + 1;
    return [
      `JHN.${chapter}`,
      {
        bookName: "John",
        bookCode: "JHN",
        chapter,
        verses,
        omitted: JOHN_OMITTED[chapter] ?? [],
        titleEs: `Juan ${chapter}`,
        audioFile: `BSB_43_Jhn_${String(chapter).padStart(3, "0")}_D.mp3`,
      },
    ];
  }),
);
