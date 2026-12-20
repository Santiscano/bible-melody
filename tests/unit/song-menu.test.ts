import { describe, expect, it } from "vitest";
import { groupSongsByArtist, normalizeArtist } from "@/lib/song-menu";
import type { SongLink } from "@/schemas/content";

const s = (title: string, artist: string, id = title): SongLink => ({
  title,
  artist,
  href: `/songs/${id}`,
});

describe("S-040 song menu grouping", () => {
  it("normalizes artist names: trim, collapse spaces, lowercase", () => {
    expect(normalizeArtist("  TAYA  ")).toBe("taya");
    expect(normalizeArtist("Hillsong   United")).toBe("hillsong united");
    expect(normalizeArtist("   ")).toBe("");
  });

  it("AC1 makes one group per artist, not one per song", () => {
    const groups = groupSongsByArtist([s("A", "TAYA"), s("B", "TAYA"), s("C", "Other")]);
    expect(groups.map((g) => g.name)).toEqual(["Other", "TAYA"]);
    expect(groups.find((g) => g.name === "TAYA")?.songs.map((x) => x.title)).toEqual(["A", "B"]);
    expect(groups.find((g) => g.name === "Other")?.songs).toHaveLength(1);
  });

  it("AC3 groups artists that differ only by case or spaces under one display name", () => {
    const groups = groupSongsByArtist([
      s("Zeta", "TAYA"),
      s("Alpha", " taya  "),
      s("Mid", "Taya"),
      s("Inner", "ta ya"),
    ]);
    const taya = groups.find((g) => g.key === "taya")!;
    expect(groups).toHaveLength(2);
    expect(taya.songs.map((x) => x.title)).toEqual(["Alpha", "Mid", "Zeta"]);
    // display name comes from the first song by title ("Alpha"), trimmed
    expect(taya.name).toBe("taya");
  });

  it("AC3 collapses repeated inner spaces in the display name", () => {
    const [g] = groupSongsByArtist([s("A", "  Hillsong    United ")]);
    expect(g.name).toBe("Hillsong United");
    expect(g.key).toBe("hillsong united");
  });

  it("AC4 a song by a new artist yields a new group without any config", () => {
    const before = groupSongsByArtist([s("A", "TAYA")]);
    const after = groupSongsByArtist([s("A", "TAYA"), s("B", "New Band")]);
    expect(before).toHaveLength(1);
    expect(after.map((g) => g.name)).toEqual(["New Band", "TAYA"]);
    expect(after[0].songs).toEqual([s("B", "New Band")]);
  });

  it("AC5 sorts artists and titles alphabetically, case-insensitive, whatever the input order", () => {
    const input = [
      s("beta", "zed"),
      s("Alpha", "Zed"),
      s("Gamma", "alpha band"),
      s("delta", "Mike"),
    ];
    const expected = groupSongsByArtist(input);
    expect(expected.map((g) => g.name)).toEqual(["alpha band", "Mike", "Zed"]);
    expect(expected[2].songs.map((x) => x.title)).toEqual(["Alpha", "beta"]);
    expect(groupSongsByArtist([...input].reverse())).toEqual(expected);
    expect(groupSongsByArtist([input[2], input[0], input[3], input[1]])).toEqual(expected);
  });

  it("AC5 breaks title ties by href so the order is stable", () => {
    const a = s("Same", "X", "BBB");
    const b = s("Same", "X", "AAA");
    expect(groupSongsByArtist([a, b])[0].songs.map((x) => x.href)).toEqual([
      "/songs/AAA",
      "/songs/BBB",
    ]);
    expect(groupSongsByArtist([b, a])[0].songs.map((x) => x.href)).toEqual([
      "/songs/AAA",
      "/songs/BBB",
    ]);
  });

  it("AC8 returns no groups when there are no songs", () => {
    expect(groupSongsByArtist([])).toEqual([]);
  });

  it("AC10 keeps songs without a usable artist in one fallback group shown last", () => {
    const groups = groupSongsByArtist([s("One", ""), s("Two", "   "), s("Three", "Zed")]);
    expect(groups.map((g) => g.name)).toEqual(["Zed", null]);
    const fallback = groups[1];
    expect(fallback.key).toBe("");
    expect(fallback.songs.map((x) => x.title)).toEqual(["One", "Two"]);
  });
});
