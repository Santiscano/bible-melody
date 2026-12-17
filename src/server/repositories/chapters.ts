import "server-only";
import { Chapter, Version } from "@/schemas/content";
import { cards, chapters, versions } from "../db/collections";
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

/**
 * Validates and upserts a chapter with its version, and brings corrected text and timings to saved cards.
 * Used by the content scripts.
 */
export async function publishChapter(version: Version, chapter: Chapter): Promise<void> {
  const { _id: versionId, ...versionFields } = Version.parse(version);
  const { _id: chapterId, ...chapterFields } = Chapter.parse(chapter);
  await (await versions()).replaceOne({ _id: versionId }, versionFields, { upsert: true });
  await (await chapters()).replaceOne({ _id: chapterId }, chapterFields, { upsert: true });
  await (
    await cards()
  ).bulkWrite(
    chapter.verses.map(({ ref }, i) => ({
      updateMany: {
        filter: { "sourceRef.chapterId": chapterId, "sourceRef.verseRef": ref },
        update: { $set: { snapshot: verseSnapshot(chapter, i) } },
      },
    })),
  );
}
