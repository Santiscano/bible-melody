export type SourceVerse = { ref: string; n: number; textEn: string };

/** Reads one chapter from the Berean tab-separated file. Text is returned exactly as published. */
export function parseBsbChapter(
  file: string,
  bookName: string,
  bookCode: string,
  chapter: number,
  expectedVerses: number,
  /** Verses this version leaves empty on purpose: numbered, but without text or audio. */
  omitted: readonly number[] = [],
): SourceVerse[] {
  const prefix = `${bookName} ${chapter}:`;
  const verses: SourceVerse[] = [];
  for (const line of file.split(/\r?\n/)) {
    if (!line.startsWith(prefix)) continue;
    const tab = line.indexOf("\t");
    const n = Number(line.slice(prefix.length, tab));
    verses.push({ ref: `${bookCode}.${chapter}.${n}`, n, textEn: line.slice(tab + 1).trim() });
  }
  const complete =
    verses.length === expectedVerses &&
    verses.every((v, i) => v.n === i + 1 && (v.textEn === "") === omitted.includes(v.n));
  if (!complete) {
    throw new Error(
      `${bookCode}.${chapter}: incomplete chapter, expected ${expectedVerses} consecutive verses, found ${verses.length}`,
    );
  }
  return verses.filter((v) => v.textEn !== "");
}
