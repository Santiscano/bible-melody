import { BSB_AUDIO_BASE_URL } from "../../src/server/domain/audio-source";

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
  audioBaseUrl: BSB_AUDIO_BASE_URL,
  narrator: "openbible.com/audio/david",
  audioAttribution:
    'Audio: Berean Standard Bible, grabación "david". Public domain. Source: OpenBible.com.',
  licenseUrl: "https://berean.bible/terms.htm",
} as const;

export type ChapterSource = {
  /** Name used by the BSB text file. */
  bookName: string;
  bookCode: string;
  chapter: number;
  titleEs: string;
  bookTitleEs: string;
  audioFile: string;
};

/** The 66 books in order: code, name in the BSB text file, Spanish name. */
const BOOKS: readonly (readonly [string, string, string])[] = [
  ["GEN", "Genesis", "Génesis"],
  ["EXO", "Exodus", "Éxodo"],
  ["LEV", "Leviticus", "Levítico"],
  ["NUM", "Numbers", "Números"],
  ["DEU", "Deuteronomy", "Deuteronomio"],
  ["JOS", "Joshua", "Josué"],
  ["JDG", "Judges", "Jueces"],
  ["RUT", "Ruth", "Rut"],
  ["1SA", "1 Samuel", "1 Samuel"],
  ["2SA", "2 Samuel", "2 Samuel"],
  ["1KI", "1 Kings", "1 Reyes"],
  ["2KI", "2 Kings", "2 Reyes"],
  ["1CH", "1 Chronicles", "1 Crónicas"],
  ["2CH", "2 Chronicles", "2 Crónicas"],
  ["EZR", "Ezra", "Esdras"],
  ["NEH", "Nehemiah", "Nehemías"],
  ["EST", "Esther", "Ester"],
  ["JOB", "Job", "Job"],
  ["PSA", "Psalm", "Salmos"],
  ["PRO", "Proverbs", "Proverbios"],
  ["ECC", "Ecclesiastes", "Eclesiastés"],
  ["SNG", "Song of Solomon", "Cantares"],
  ["ISA", "Isaiah", "Isaías"],
  ["JER", "Jeremiah", "Jeremías"],
  ["LAM", "Lamentations", "Lamentaciones"],
  ["EZK", "Ezekiel", "Ezequiel"],
  ["DAN", "Daniel", "Daniel"],
  ["HOS", "Hosea", "Oseas"],
  ["JOL", "Joel", "Joel"],
  ["AMO", "Amos", "Amós"],
  ["OBA", "Obadiah", "Abdías"],
  ["JON", "Jonah", "Jonás"],
  ["MIC", "Micah", "Miqueas"],
  ["NAM", "Nahum", "Nahúm"],
  ["HAB", "Habakkuk", "Habacuc"],
  ["ZEP", "Zephaniah", "Sofonías"],
  ["HAG", "Haggai", "Hageo"],
  ["ZEC", "Zechariah", "Zacarías"],
  ["MAL", "Malachi", "Malaquías"],
  ["MAT", "Matthew", "Mateo"],
  ["MRK", "Mark", "Marcos"],
  ["LUK", "Luke", "Lucas"],
  ["JHN", "John", "Juan"],
  ["ACT", "Acts", "Hechos"],
  ["ROM", "Romans", "Romanos"],
  ["1CO", "1 Corinthians", "1 Corintios"],
  ["2CO", "2 Corinthians", "2 Corintios"],
  ["GAL", "Galatians", "Gálatas"],
  ["EPH", "Ephesians", "Efesios"],
  ["PHP", "Philippians", "Filipenses"],
  ["COL", "Colossians", "Colosenses"],
  ["1TH", "1 Thessalonians", "1 Tesalonicenses"],
  ["2TH", "2 Thessalonians", "2 Tesalonicenses"],
  ["1TI", "1 Timothy", "1 Timoteo"],
  ["2TI", "2 Timothy", "2 Timoteo"],
  ["TIT", "Titus", "Tito"],
  ["PHM", "Philemon", "Filemón"],
  ["HEB", "Hebrews", "Hebreos"],
  ["JAS", "James", "Santiago"],
  ["1PE", "1 Peter", "1 Pedro"],
  ["2PE", "2 Peter", "2 Pedro"],
  ["1JN", "1 John", "1 Juan"],
  ["2JN", "2 John", "2 Juan"],
  ["3JN", "3 John", "3 Juan"],
  ["JUD", "Jude", "Judas"],
  ["REV", "Revelation", "Apocalipsis"],
];

/** Source of a chapter such as `JHN.3`, or null if the book is unknown. */
export function chapterSource(ref: string): ChapterSource | null {
  const match = /^([1-3A-Z][A-Z]{2})\.([1-9]\d*)$/.exec(ref);
  const index = BOOKS.findIndex(([code]) => code === match?.[1]);
  if (!match || index < 0) return null;
  const [bookCode, bookName, bookTitleEs] = BOOKS[index];
  const chapter = Number(match[2]);
  const number = String(index + 1).padStart(2, "0");
  // "Rom", "1Co" for the books with a number, and "Tts" for Titus, the only exception.
  const code = bookCode === "TIT" ? "TTS" : bookCode;
  const short = code.toLowerCase().replace(/[a-z]/, (letter) => letter.toUpperCase());
  return {
    bookName,
    bookCode,
    chapter,
    bookTitleEs,
    // A single psalm is "Salmo", the book is "Salmos".
    titleEs: `${bookCode === "PSA" ? "Salmo" : bookTitleEs} ${chapter}`,
    audioFile: `BSB_${number}_${short}_${String(chapter).padStart(3, "0")}_D.mp3`,
  };
}
