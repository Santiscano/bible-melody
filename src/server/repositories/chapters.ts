import "server-only";
import { Chapter, type Verse, Version } from "@/schemas/content";
import { cards, chapters, versions } from "../db/collections";
import { keepChapterCorrections } from "../domain/corrections";
import { verseSnapshot } from "../domain/snapshot";

export async function findChapter(id: string): Promise<Chapter | null> {
  return (await chapters()).findOne({ _id: id });
}

export async function findVersion(id: string): Promise<Version | null> {
  return (await versions()).findOne({ _id: id });
}

export async function listChapters(): Promise<
  Pick<Chapter, "_id" | "versionId" | "ref" | "title" | "bookTitle">[]
> {
  return (await chapters())
    .find({}, { projection: { versionId: 1, ref: 1, title: 1, bookTitle: 1 } })
    .sort({ _id: 1 })
    .collation({ locale: "en", numericOrdering: true }) // chapter 10 goes after chapter 2
    .toArray();
}

/** Brings corrected text and timings of a chapter to the cards mined from it. */
async function refreshVerseCards(chapter: Chapter): Promise<void> {
  await (
    await cards()
  ).bulkWrite(
    chapter.verses.map(({ ref }, i) => ({
      updateMany: {
        filter: { "sourceRef.chapterId": chapter._id, "sourceRef.verseRef": ref },
        update: { $set: { snapshot: verseSnapshot(chapter, i) } },
      },
    })),
  );
}

/** Saves corrected verses only if nobody changed the chapter since it was read. */
export async function replaceVerses(read: Chapter, verses: Verse[]): Promise<boolean> {
  const next = Chapter.parse({ ...read, verses });
  const { matchedCount } = await (
    await chapters()
  ).updateOne({ _id: read._id, verses: read.verses }, { $set: { verses: next.verses } });
  if (matchedCount === 1) await refreshVerseCards(next);
  return matchedCount === 1;
}

/**
 * Validates and upserts a chapter with its version, and brings corrected text and timings to saved cards.
 * Corrections made in the app survive (ADR-0016). Used by the content scripts.
 */
export async function publishChapter(version: Version, chapter: Chapter): Promise<void> {
  const { _id: versionId, ...versionFields } = Version.parse(version);
  const parsed = Chapter.parse(chapter);
  const merged = keepChapterCorrections(await findChapter(parsed._id), parsed);
  const { _id: chapterId, ...chapterFields } = merged;
  await (await versions()).replaceOne({ _id: versionId }, versionFields, { upsert: true });
  await (await chapters()).replaceOne({ _id: chapterId }, chapterFields, { upsert: true });
  await refreshVerseCards(merged);
}
