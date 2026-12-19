import "server-only";
import { cache } from "react";
import {
  SaveOffsetInput,
  type SaveOffsetResult,
  type SongLink,
  type SongView,
} from "@/schemas/content";
import { findSong, listSongs, setSongOffset } from "../../repositories/songs";

/** Cached per request: the menu and the home page both need it. */
export const listSongLinks = cache(async (): Promise<SongLink[]> =>
  (await listSongs()).map((s) => ({ title: s.title, href: `/songs/${s._id}` })),
);

export async function getSongView(id: string): Promise<SongView | null> {
  const song = await findSong(id);
  if (!song) return null;
  return {
    id: song._id,
    videoId: song.youtubeVideoId,
    title: song.title,
    artist: song.artist,
    channelTitle: song.channelTitle,
    videoTitle: song.video.title,
    offsetMs: song.offsetMs,
    lines: song.lines.map(({ idx, startMs, endMs, textEn, textEs }) => ({
      idx,
      startMs,
      endMs,
      textEn,
      textEs,
    })),
  };
}

export async function saveSongOffset(input: unknown): Promise<SaveOffsetResult> {
  const parsed = SaveOffsetInput.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid_input" };
  const found = await setSongOffset(parsed.data.songId, parsed.data.offsetMs);
  return found ? { ok: true } : { ok: false, code: "invalid_input" };
}
