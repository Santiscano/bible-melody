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
async function refreshVerseCards(chapterId: string): Promise<void> {
  // Read again: another save may have finished since this one.
  const chapter = await findChapter(chapterId);
  if (!chapter) return;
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
  if (matchedCount === 1) await refreshVerseCards(read._id);
  return matchedCount === 1;
}

/** A correction saved between the read and the write makes it read and merge again. */
async function writeKeepingCorrections(incoming: Chapter): Promise<boolean> {
  const collection = await chapters();
  for (let i = 0; i < 3; i++) {
    const stored = await findChapter(incoming._id);
    const { _id, ...fields } = keepChapterCorrections(stored, incoming);
    if (!stored) {
      await collection.replaceOne({ _id }, fields, { upsert: true });
      return true;
    }
    const { matchedCount } = await collection.replaceOne({ _id, verses: stored.verses }, fields);
    if (matchedCount === 1) return true;
  }
  return false;
}

/**
 * Validates and upserts a chapter with its version, and brings corrected text and timings to saved cards.
 * Corrections made in the app survive (ADR-0016). Used by the content scripts.
 */
export async function publishChapter(version: Version, chapter: Chapter): Promise<void> {
  const { _id: versionId, ...versionFields } = Version.parse(version);
  const parsed = Chapter.parse(chapter);
  await (await versions()).replaceOne({ _id: versionId }, versionFields, { upsert: true });
  if (!(await writeKeepingCorrections(parsed)))
    throw new Error(`${parsed._id} kept changing while it was published. Try again.`);
  await refreshVerseCards(parsed._id);
}
