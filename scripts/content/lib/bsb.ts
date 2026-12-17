export type SourceVerse = { ref: string; n: number; textEn: string };

/**
 * Reads one chapter from the Berean tab-separated file. Text is returned exactly as published.
 * Verses the BSB leaves empty on purpose (such as John 5:4) keep their number but are skipped.
 */
export function parseBsbChapter(
  file: string,
  bookName: string,
  bookCode: string,
  chapter: number,
): SourceVerse[] {
  const prefix = `${bookName} ${chapter}:`;
  const verses: SourceVerse[] = [];
  for (const line of file.split(/\r?\n/)) {
    if (!line.startsWith(prefix)) continue;
    const tab = line.indexOf("\t");
    const n = Number(line.slice(prefix.length, tab));
    verses.push({ ref: `${bookCode}.${chapter}.${n}`, n, textEn: line.slice(tab + 1).trim() });
  }
  const consecutive = verses.every((v, i) => v.n === i + 1);
  if (!verses.some((v) => v.textEn) || !consecutive) {
    throw new Error(
      `${bookCode}.${chapter}: incomplete chapter, found ${verses.length} verses${consecutive ? "" : " with gaps"}`,
    );
  }
  return verses.filter((v) => v.textEn !== "");
}
