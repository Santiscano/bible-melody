import "server-only";
import { Song, type LyricLine } from "@/schemas/content";
import { lyricUnits } from "@/lib/lyric-units";
import { cards, songs } from "../db/collections";
import { keepSongCorrections } from "../domain/corrections";
import { lyricSnapshot, lyricSourceRef } from "../domain/snapshot";

export async function listSongs(): Promise<Pick<Song, "_id" | "title" | "artist">[]> {
  return (await songs())
    .find({}, { projection: { title: 1, artist: 1 } })
    .sort({ title: 1 })
    .collation({ locale: "en" })
    .toArray();
}

/** Only what the song page shows: no phrase pairs or provenance. */
export type SongPage = Pick<
  Song,
  "_id" | "youtubeVideoId" | "title" | "artist" | "channelTitle" | "offsetMs"
> & {
  video: Pick<Song["video"], "title">;
  lines: Pick<LyricLine, "idx" | "startMs" | "endMs" | "textEn" | "textEs">[];
};

export async function findSong(id: string): Promise<SongPage | null> {
  return (await songs()).findOne<SongPage>(
    { _id: id },
    {
      projection: {
        youtubeVideoId: 1,
        title: 1,
        artist: 1,
        channelTitle: 1,
        offsetMs: 1,
        "video.title": 1,
        "lines.idx": 1,
        "lines.startMs": 1,
        "lines.endMs": 1,
        "lines.textEn": 1,
        "lines.textEs": 1,
      },
    },
  );
}

/** The whole song, phrase pairs and provenance included. */
export async function findFullSong(id: string): Promise<Song | null> {
  return (await songs()).findOne({ _id: id });
}

/** Current offset of each song that exists. */
export async function findSongOffsets(ids: string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const found = await (
    await songs()
  )
    .find({ _id: { $in: ids } }, { projection: { offsetMs: 1 } })
    .toArray();
  return new Map(found.map((s) => [s._id, s.offsetMs]));
}

/** Brings corrected text and times of a song to the cards mined from it. */
async function refreshLyricCards(songId: string): Promise<void> {
  // Read again: another save may have finished since this one.
  const song = await findFullSong(songId);
  if (!song) return;
  const units = lyricUnits(song.lines).filter((u) => u.key === u.lines[0]);
  await (
    await cards()
  ).bulkWrite(
    units.map((unit) => {
      const ref = lyricSourceRef(song._id, unit.key);
      return {
        updateMany: {
          filter: { "sourceRef.chapterId": ref.chapterId, "sourceRef.verseRef": ref.verseRef },
          update: { $set: { snapshot: lyricSnapshot(song, unit) } },
        },
      };
    }),
  );
}

/** Saves reviewed lines only if nobody changed the song since it was read. */
export async function replaceLines(read: Song, lines: LyricLine[]): Promise<boolean> {
  const next = Song.parse({ ...read, lines });
  const { matchedCount } = await (
    await songs()
  ).updateOne({ _id: read._id, lines: read.lines }, { $set: { lines: next.lines } });
  if (matchedCount === 1) await refreshLyricCards(read._id);
  return matchedCount === 1;
}

/**
 * Used by the content scripts and the automatic translation. Keeps the learner's offset when the
 * song is published again, and the translations reviewed in the app (ADR-0016). With `insertOnly` an existing song is never touched (nothing is
 * overwritten); `written` says whether this call created it.
 */
export async function publishSong(
  song: Song,
  options: { insertOnly?: boolean } = {},
): Promise<{ written: boolean }> {
  const { _id, offsetMs, ...fields } = Song.parse(song);
  const collection = await songs();
  if (!options.insertOnly) {
    // A correction saved between the read and the write makes it read and merge again.
    for (let i = 0; i < 3; i++) {
      const stored = await findFullSong(_id);
      const { lines } = keepSongCorrections(stored, { _id, offsetMs, ...fields });
      const { matchedCount, upsertedCount } = await collection.updateOne(
        stored ? { _id, lines: stored.lines } : { _id },
        { $set: { ...fields, lines }, $setOnInsert: { offsetMs } },
        { upsert: !stored },
      );
      if (matchedCount + upsertedCount === 0) continue;
      await refreshLyricCards(_id);
      return { written: true };
    }
    throw new Error(`${_id} kept changing while it was published. Try again.`);
  }
  try {
    const { upsertedCount } = await collection.updateOne(
      { _id },
      { $setOnInsert: { ...fields, offsetMs } },
      { upsert: true },
    );
    return { written: upsertedCount === 1 };
  } catch (error) {
    // Two writers upserting the same new id: the loser finds it already there.
    if ((error as { code?: number }).code === 11000) return { written: false };
    throw error;
  }
}

/** Returns false when the song does not exist. */
export async function setSongOffset(id: string, offsetMs: number): Promise<boolean> {
  const { matchedCount } = await (await songs()).updateOne({ _id: id }, { $set: { offsetMs } });
  return matchedCount === 1;
}

/** True when the song is published. Reads the id only. */
export async function songExists(id: string): Promise<boolean> {
  return (await (await songs()).findOne({ _id: id }, { projection: { _id: 1 } })) !== null;
}

/** Number of lines of a published song, or null when it is not published. */
export async function songLineCount(id: string): Promise<number | null> {
  const [found] = await (
    await songs()
  )
    .aggregate<{ n: number }>([
      { $match: { _id: id } },
      { $project: { _id: 0, n: { $size: "$lines" } } },
    ])
    .toArray();
  return found?.n ?? null;
}
