/** One LRCLIB record that a search returned, without its lyrics text. */
export type LyricsCandidate = {
  id: number;
  trackName: string;
  artistName: string;
  syncedLyrics: string | null;
};
export type LyricsChoice<C> =
  { kind: "chosen"; candidate: C } | { kind: "none" } | { kind: "ambiguous"; ids: number[] };

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * Chooses among search results (S-036): only synced lyrics count; then the exact title and artist,
 * when any candidate has them. Records with the very same lyrics are one candidate. The video's
 * length is not used: reading it from YouTube is not allowed (S-036 licensing). Anything else is ambiguous: a
 * wrong song is worse than asking for the id.
 */
export function chooseLyrics<C extends LyricsCandidate>(
  candidates: readonly C[],
  wanted: { title: string; artist: string },
): LyricsChoice<C> {
  let left = candidates.filter((c) => c.syncedLyrics?.trim());
  if (left.length === 0) return { kind: "none" };
  const exact = left.filter(
    (c) =>
      plain(c.trackName) === plain(wanted.title) && plain(c.artistName) === plain(wanted.artist),
  );
  if (exact.length) left = exact;
  left = left.filter((c, i) => left.findIndex((o) => o.syncedLyrics === c.syncedLyrics) === i);
  return left.length === 1
    ? { kind: "chosen", candidate: left[0] }
    : { kind: "ambiguous", ids: left.map((c) => c.id) };
}
