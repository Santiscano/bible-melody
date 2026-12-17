import "server-only";
import { groupByBook, type Book } from "@/lib/library";
import type { ChapterView } from "@/schemas/content";
import { findMinedRefs } from "../repositories/cards";
import { findChapter, findVersion, listChapters } from "../repositories/chapters";
import { OWNER_ID } from "./user";

export async function listBooks(): Promise<Book[]> {
  return groupByBook(await listChapters());
}

export async function getChapterView(id: string): Promise<ChapterView | null> {
  const chapter = await findChapter(id);
  if (!chapter) return null;
  const [version, minedRefs] = await Promise.all([
    findVersion(chapter.versionId),
    findMinedRefs(OWNER_ID, id),
  ]);
  if (!version) throw new Error(`Chapter ${id} has no version document`);
  return {
    id,
    title: chapter.title,
    versionName: version.name,
    audio: { url: chapter.audio.url, durationMs: chapter.audio.durationMs },
    attributions: [version.attribution, chapter.audio.attribution],
    verses: chapter.verses.map(({ ref, n, textEn, textEs, phrasePairs, startMs, endMs }) => ({
      ref,
      n,
      textEn,
      textEs,
      phrasePairs,
      startMs,
      endMs,
    })),
    minedRefs,
  };
}
