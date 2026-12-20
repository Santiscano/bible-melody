import { describe, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import { ensureIndexes } from "@/server/db/indexes";
import { findSong, publishSong, setSongOffset } from "@/server/repositories/songs";
import { song } from "../helpers/fixtures";
import { setupTestDb } from "../helpers/db";

setupTestDb();

describe("S-011 AC5 indexes", () => {
  it("can sort the song list by title with an index", async () => {
    await ensureIndexes();
    const indexes = await (await getDb()).collection("songs").indexes();
    expect(indexes).toContainEqual(
      expect.objectContaining({
        key: { title: 1 },
        collation: expect.objectContaining({ locale: "en" }),
      }),
    );
  });
});

describe("S-011 AC4 the song keeps the learner's offset", () => {
  it("keeps it when the song is published again", async () => {
    await publishSong(song);
    expect(await setSongOffset(song._id, 750)).toBe(true);
    await publishSong({ ...song, title: "Test Song (new)" });
    const saved = await findSong(song._id);
    expect(saved?.offsetMs).toBe(750);
    expect(saved?.title).toBe("Test Song (new)");
  });
  it("says when the song does not exist", async () => {
    expect(await setSongOffset("BBBBBBBBBBB", 250)).toBe(false);
  });
});

describe("S-040 AC4 the menu groups published songs by artist", () => {
  it("AC4 a song by a second artist adds a group with no other change", async () => {
    const { listSongMenu } = await import("@/server/services/songs");
    await publishSong(song);
    const one = await listSongMenu();
    expect(one.map((g) => g.name)).toEqual(["Test Artist"]);
    expect(one[0].songs).toEqual([
      { title: "Test Song", artist: "Test Artist", href: "/songs/AAAAAAAAAAA" },
    ]);

    await publishSong({
      ...song,
      _id: "EEEEEEEEEEE",
      youtubeVideoId: "EEEEEEEEEEE",
      title: "Another Song",
      artist: "  another   ARTIST ",
    });
    const two = await listSongMenu();
    expect(two.map((g) => g.name)).toEqual(["another ARTIST", "Test Artist"]);
    expect(two[0].songs.map((x) => x.href)).toEqual(["/songs/EEEEEEEEEEE"]);
  });
});
