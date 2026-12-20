import type { ArtistSongs, SongLink } from "@/schemas/content";

const collator = new Intl.Collator("en", { sensitivity: "base" });

const collapse = (artist: string) => artist.trim().replace(/\s+/g, " ");

/** Grouping key: trimmed, whitespace-collapsed, lowercase. Empty = no usable artist. */
export function normalizeArtist(artist: string): string {
  return collapse(artist).toLowerCase();
}

const bySong = (a: SongLink, b: SongLink) =>
  collator.compare(a.title, b.title) || a.href.localeCompare(b.href);

/** Groups songs by artist; order never depends on the input order. */
export function groupSongsByArtist(songs: SongLink[]): ArtistSongs[] {
  const byKey = new Map<string, SongLink[]>();
  for (const song of songs) {
    const key = normalizeArtist(song.artist);
    const list = byKey.get(key);
    if (list) list.push(song);
    else byKey.set(key, [song]);
  }
  const groups: ArtistSongs[] = [];
  for (const [key, list] of byKey) {
    list.sort(bySong);
    groups.push({ key, name: key === "" ? null : collapse(list[0].artist), songs: list });
  }
  return groups.sort((a, b) => {
    if (a.name === null) return 1;
    if (b.name === null) return -1;
    return collator.compare(a.name, b.name) || a.key.localeCompare(b.key);
  });
}
