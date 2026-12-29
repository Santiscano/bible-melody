import { clipBounds } from "@/lib/sync";
import { type LyricUnit, lyricUnits, unitText } from "@/lib/lyric-units";
import type { Chapter, Song } from "@/schemas/content";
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

export const lyricSourceRef = (songId: string, key: number): CardDoc["sourceRef"] => ({
  chapterId: `YT:${songId}`,
  verseRef: `${songId}.${key}`,
});

/** What a lyric card keeps: its lines and what playing and crediting them needs (S-013). */
export function lyricSnapshot(song: Song, unit: LyricUnit): CardDoc["snapshot"] {
  const units = lyricUnits(song.lines);
  const at = units.findIndex((u) => u.lines[0] === unit.lines[0]);
  return {
    title: `${song.title} · ${song.artist}`,
    ...unitText(unit, song.lines),
    ...clipBounds(units, at),
    video: {
      videoId: song.youtubeVideoId,
      title: song.video.title,
      channelTitle: song.channelTitle,
    },
    lyrics:
      song.lyrics.source === "lrclib"
        ? {
            source: song.lyrics.source,
            lrclibId: song.lyrics.lrclibId,
            fetchedAt: song.lyrics.fetchedAt,
          }
        : // A pasted song keeps its whole provenance: the card credits it (licensing P3, P5).
          song.lyrics,
  };
}
