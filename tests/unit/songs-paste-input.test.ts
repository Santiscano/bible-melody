// S-046: the schemas of a pasted song (limits, origin, URL) and today's documents under them.
// INVENTED lyrics only.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PastedOrigin, Song } from "@/schemas/content";
import { CardDoc } from "@/schemas/learning";
import { PastedSongDetails, SongIngestion, SongSource } from "@/schemas/songs";
import { song } from "../helpers/fixtures";
import { BOOKLET, BY_EAR, LICENSE, SITE } from "../helpers/paste";

const details = {
  youtubeUrl: "https://www.youtube.com/watch?v=abcDEF12_-x",
  title: "Quiet Harbor Demo",
  artist: "Nobody Band",
  lyrics: "Lantern on the quiet shore\nCarry me where rivers run",
  origin: SITE,
};
const accepts = (over: Record<string, unknown>) =>
  PastedSongDetails.safeParse({ ...details, ...over }).success;
const rows = (count: number, length: number) =>
  Array.from({ length: count }, () => "a".repeat(length)).join("\n");

describe("S-046 AC7 fields and limits", () => {
  it("AC7 accepts a complete song", () => {
    expect(accepts({})).toBe(true);
  });
  it.each([
    ["a link that is not YouTube", { youtubeUrl: "https://example.com/watch?v=abcDEF12_-x" }],
    ["an empty link", { youtubeUrl: "" }],
    ["an empty title", { title: "" }],
    ["a blank title", { title: "   " }],
    ["a title over 200 characters", { title: "a".repeat(201) }],
    ["an empty artist", { artist: "" }],
    ["an artist over 200 characters", { artist: "a".repeat(201) }],
    ["empty lyrics", { lyrics: "" }],
    ["lyrics with blank rows only", { lyrics: "\n  \n\t\n" }],
    ["201 lines", { lyrics: rows(201, 5) }],
    ["a line of 201 characters", { lyrics: rows(1, 201) }],
    ["more than 10,000 characters in total", { lyrics: rows(51, 200) }],
    ["no origin", { origin: undefined }],
  ])("AC7 refuses %s", (_n, over) => {
    expect(accepts(over)).toBe(false);
  });
  it.each([
    ["title and artist of 200 characters", { title: "a".repeat(200), artist: "b".repeat(200) }],
    ["200 lines", { lyrics: rows(200, 40) }],
    ["a line of 200 characters", { lyrics: rows(1, 200) }],
    ["just under 10,000 characters", { lyrics: rows(50, 199) }],
    ["200 lines plus blank rows", { lyrics: rows(200, 5).replaceAll("\n", "\n\n") }],
  ])("AC7 accepts %s", (_n, over) => {
    expect(accepts(over)).toBe(true);
  });
});

describe("S-046 AC1 AC7 the origin (licensing P1, P3)", () => {
  it.each([
    ["an official site", SITE],
    ["an official site over http", { ...SITE, url: "http://band.example.test/a" }],
    ["a booklet", BOOKLET],
    ["by ear without a detail", BY_EAR],
    ["by ear with a detail", { kind: "byEar", detail: "From the live video" }],
  ])("AC1 accepts %s", (_n, origin) => {
    expect(PastedOrigin.parse(origin)).toEqual(origin);
  });
  it.each([
    ["another kind", { kind: "other", detail: "somewhere" }],
    ["a video description", { kind: "videoDescription", detail: "somewhere" }],
    ["free text", "a website"],
    ["a site without detail", { kind: "officialSite", url: "https://band.example.test/" }],
    ["a site with an empty detail", { ...SITE, detail: "" }],
    ["a site without URL", { kind: "officialSite", detail: "Site" }],
    ["a booklet without detail", { kind: "booklet" }],
    ["a booklet with a blank detail", { kind: "booklet", detail: "  " }],
    ["a detail over 200 characters", { kind: "booklet", detail: "a".repeat(201) }],
    ["a URL over 500 characters", { ...SITE, url: `https://a.example.test/${"a".repeat(500)}` }],
    ["a javascript: URL", { ...SITE, url: "javascript:alert(1)" }],
    ["a data: URL", { ...SITE, url: "data:text/plain,x" }],
    ["an ftp: URL", { ...SITE, url: "ftp://band.example.test/a" }],
    ["a URL without scheme", { ...SITE, url: "band.example.test/a" }],
  ])("AC7 refuses %s", (_n, origin) => {
    expect(PastedOrigin.safeParse(origin).success).toBe(false);
  });
});

const fetchedAt = new Date("2026-01-01T00:00:00Z");
const pastedLyrics = { source: "pasted" as const, origin: SITE, fetchedAt, license: LICENSE };
const golden = JSON.parse(readFileSync("tests/fixtures/songs/golden-source.json", "utf8"));
const { lrclib, ...noOrigin } = golden;

describe("S-046 AC1 the stored shapes accept a pasted song", () => {
  it("AC1 a source holds the pasted origin instead of LRCLIB", () => {
    expect(SongSource.parse({ ...noOrigin, pasted: SITE }).pasted).toEqual(SITE);
  });
  it("AC1 a source needs exactly one origin: neither or both are refused", () => {
    expect(SongSource.safeParse(noOrigin).success).toBe(false);
    expect(SongSource.safeParse({ ...noOrigin, lrclib, pasted: SITE }).success).toBe(false);
  });
  it("AC1 a song and a lyric card keep the pasted lyrics provenance", () => {
    expect(Song.parse({ ...song, lyrics: pastedLyrics }).lyrics).toEqual(pastedLyrics);
    const lyrics = CardDoc.shape.snapshot.shape.lyrics.parse(pastedLyrics);
    expect(lyrics).toEqual(pastedLyrics);
  });
});

describe("S-046 AC14 today's documents are still valid", () => {
  it("AC14 the golden source.json parses unchanged", () => {
    expect(SongSource.parse(golden)).toEqual({ ...golden, fetchedAt: new Date(golden.fetchedAt) });
  });
  it("AC14 a song, a waiting record and a card from LRCLIB parse unchanged", () => {
    expect(Song.parse(song)).toEqual(song);
    const record = {
      _id: "abcDEF12_-x",
      status: "pendingTranslation",
      attempt: 1,
      request: { lrclibId: 9001 },
      offsetMs: 0,
      source: golden,
      startedAt: fetchedAt,
      updatedAt: fetchedAt,
    };
    expect(SongIngestion.parse(record).source?.lrclib).toEqual(golden.lrclib);
    const lyrics = { source: "lrclib", lrclibId: 1, fetchedAt };
    expect(CardDoc.shape.snapshot.shape.lyrics.parse(lyrics)).toEqual(lyrics);
    expect(CardDoc.shape.snapshot.shape.lyrics.parse(undefined)).toBeUndefined();
  });
});
