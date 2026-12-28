// S-036 AC1-AC4: which LRCLIB search result is used. Pure. Lyrics are INVENTED.
import { describe, expect, it } from "vitest";
import { chooseLyrics, type LyricsCandidate } from "@/server/domain/lyrics-match";

const wanted = { title: "Shore Song", artist: "Invented Artist" };
const entry = (id: number, over: Partial<LyricsCandidate> = {}): LyricsCandidate => ({
  id,
  trackName: "Shore Song",
  artistName: "Invented Artist",
  syncedLyrics: `[00:01.00]line of ${id}`,
  ...over,
});
const chosen = (result: ReturnType<typeof chooseLyrics>) =>
  result.kind === "chosen" ? result.candidate.id : result;

describe("S-036 chooseLyrics", () => {
  it("AC1 takes the only synced candidate", () => {
    expect(chosen(chooseLyrics([entry(1)], wanted))).toBe(1);
  });
  it("AC2 never takes a candidate without synced lyrics", () => {
    const list = [entry(1, { syncedLyrics: null }), entry(2, { syncedLyrics: " " }), entry(3)];
    expect(chosen(chooseLyrics(list, wanted))).toBe(3);
  });
  it("AC2 an exact title and artist wins over a partial match, ignoring case and accents", () => {
    const list = [
      entry(1, { trackName: "Shore Song (Live)" }),
      entry(2, { trackName: "SHORE  SÓNG", artistName: "invented artist" }),
      entry(3, { artistName: "Cover Band" }),
    ];
    expect(chosen(chooseLyrics(list, wanted))).toBe(2);
  });
  it("AC3 several different lyrics are ambiguous, ids only", () => {
    expect(chooseLyrics([entry(1), entry(2)], wanted)).toEqual({ kind: "ambiguous", ids: [1, 2] });
  });
  it("AC2 records with the very same lyrics count as one", () => {
    const list = [entry(1), entry(2, { syncedLyrics: entry(1).syncedLyrics })];
    expect(chosen(chooseLyrics(list, wanted))).toBe(1);
  });
  it("AC4 no candidates, or none synced, is none", () => {
    expect(chooseLyrics([], wanted)).toEqual({ kind: "none" });
    expect(chooseLyrics([entry(1, { syncedLyrics: null })], wanted)).toEqual({ kind: "none" });
  });
});
