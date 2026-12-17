import { clipBounds } from "@/lib/sync";
import type { Chapter } from "@/schemas/content";
import type { CardDoc } from "@/schemas/learning";

/** What a card keeps from its verse, so reviews do not need the chapter. */
export function verseSnapshot(chapter: Chapter, index: number): CardDoc["snapshot"] {
  const { n, textEn, textEs, phrasePairs } = chapter.verses[index];
  return {
    title: `${chapter.title}:${n}`,
    textEn,
    textEs,
    phrasePairs,
    ...clipBounds(chapter.verses, index),
    audioUrl: chapter.audio.url,
  };
}
