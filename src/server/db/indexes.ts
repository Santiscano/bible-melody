import "server-only";
import { cards, reviewLogs, songs } from "./collections";

/** Indexes of ADR-0008. Creating an index that already exists does nothing. */
export async function ensureIndexes(): Promise<string[]> {
  return [
    ...(await (
      await cards()
    ).createIndexes([
      { key: { userId: 1, "srs.dueAt": 1 } },
      { key: { userId: 1, "sourceRef.chapterId": 1, "sourceRef.verseRef": 1 }, unique: true },
    ])),
    ...(await (
      await reviewLogs()
    ).createIndexes([
      { key: { cardId: 1, reviewedAt: -1 } },
      { key: { userId: 1, reviewedAt: -1 } },
    ])),
    ...(await (
      await songs()
    ).createIndexes([
      { key: { youtubeVideoId: 1 }, unique: true },
      // listSongs sorts by title with this collation
      { key: { title: 1 }, collation: { locale: "en" } },
    ])),
  ];
}
