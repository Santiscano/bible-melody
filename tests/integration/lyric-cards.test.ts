// S-013: lyric lines in the deck, against an in-memory MongoDB. Lyrics are INVENTED.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import { ensureIndexes } from "@/server/db/indexes";
import { publishChapter } from "@/server/repositories/chapters";
import { publishSong } from "@/server/repositories/songs";
import {
  getDrillCards,
  getReviewSession,
  gradeCard,
  mineLyric,
  mineVerse,
} from "@/server/services/learning";
import { getSongView, saveSongOffset } from "@/server/services/songs";
import type { Song } from "@/schemas/content";
import { chapter, song as base, version } from "../helpers/fixtures";
import { setupTestDb } from "../helpers/db";

setupTestDb();
const now = new Date("2026-01-10T12:00:00Z");
const line = (idx: number, textEn: string, textEs: string): Song["lines"][number] => ({
  ...base.lines[0],
  idx,
  startMs: 1000 + idx * 2000,
  endMs: 3000 + idx * 2000,
  textEn,
  textEs,
  phrasePairs: [{ en: textEn, es: textEs }],
});
const song: Song = {
  ...base,
  lines: [
    line(0, "Light is on the hill", "La luz está en la colina"),
    line(1, "Oh my", "Oh mi"),
    line(2, "river home", "río hogar"),
    line(3, "Light is on the hill", "La luz está en la colina"),
  ],
};
const cards = async () => (await getDb()).collection("cards");
const mine = (lineIdx: number) => mineLyric({ songId: song._id, lineIdx }, now);

beforeEach(async () => {
  await ensureIndexes();
  await publishSong(song);
});

describe("S-013 lyric cards", () => {
  it("AC1 creates a stage 1 card with the line, its video and its provenance", async () => {
    expect(await mine(0)).toEqual({ ok: true, created: true });
    const card = await (await cards()).findOne({});
    expect(card).toMatchObject({
      kind: "lyric",
      sourceRef: { chapterId: "YT:AAAAAAAAAAA", verseRef: "AAAAAAAAAAA.0" },
      srs: { stage: 1 },
      snapshot: {
        title: "Test Song · Test Artist",
        textEn: "Light is on the hill",
        textEs: "La luz está en la colina",
        video: { videoId: "AAAAAAAAAAA", title: "Test Video", channelTitle: "Test Channel" },
        lyrics: { source: "lrclib", lrclibId: 1 },
      },
    });
    expect(card?.snapshot).not.toHaveProperty("audioUrl");
  });
  it("AC2 any line of a joined group makes the same card, wording unchanged", async () => {
    expect(await mine(2)).toEqual({ ok: true, created: true });
    expect(await mine(1)).toEqual({ ok: true, created: false });
    const card = await (await cards()).findOne({});
    expect(card?.snapshot).toMatchObject({
      textEn: "Oh my\nriver home",
      textEs: "Oh mi\nrío hogar",
    });
    expect((await getSongView(song._id))?.lines.map((l) => l.unit)).toEqual([0, 1, 1, 0]);
    expect((await getSongView(song._id))?.minedUnits).toEqual([1]);
  });
  it("AC3 a repeated line gives one card, even at the same time", async () => {
    const results = await Promise.all([mine(0), mine(3)]);
    expect(results.filter((r) => r.ok && r.created)).toHaveLength(1);
    expect(await (await cards()).countDocuments()).toBe(1);
  });
  it("AC4 is reviewed with the same schedule, next to verse cards, with the current offset", async () => {
    await publishChapter(version, chapter);
    await mineVerse({ chapterId: chapter._id, verseRef: "JHN.1.1" }, now);
    await mine(0);
    await mine(1); // two lyric cards: the unique index must not mix them
    await saveSongOffset({ songId: song._id, offsetMs: 500 });
    const session = await getReviewSession(now);
    expect(session.cards.map((c) => c.offsetMs)).toEqual([undefined, 500, 500]);
    const result = await gradeCard(
      { cardId: session.cards[1].id, expectedReps: 0, rating: 1, hintUsed: false, elapsedMs: 10 },
      now,
    );
    expect(result).toMatchObject({ ok: true, repeat: { offsetMs: 500, reps: 1 } });
  });
  it("S-047 AC1 keeps an offset of -20 s, and the cards use it", async () => {
    await mine(0);
    expect(await saveSongOffset({ songId: song._id, offsetMs: -20_000 })).toEqual({ ok: true });
    expect((await getReviewSession(now)).cards.map((c) => c.offsetMs)).toEqual([-20_000]);
  });
  it.each([1.5, "100", 1e20])("S-047 AC4 refuses to save an offset of %s", async (offsetMs) => {
    await mine(0);
    expect(await saveSongOffset({ songId: song._id, offsetMs })).toEqual({
      ok: false,
      code: "invalid_input",
    });
    expect((await getReviewSession(now)).cards.map((c) => c.offsetMs)).toEqual([0]);
  });
  it("S-010 AC1 AC3 the drill lists every active card, due first, and writes nothing", async () => {
    await mine(0);
    await mine(1);
    const [first] = (await getReviewSession(now)).cards;
    await gradeCard(
      { cardId: first.id, expectedReps: 0, rating: 4, hintUsed: false, elapsedMs: 10 },
      now,
    );
    const before = await (await cards()).find().toArray();
    const drill = await getDrillCards();
    expect(drill.map((c) => c.snapshot.textEn)).toEqual([
      "Oh my\nriver home",
      "Light is on the hill",
    ]);
    expect(drill[0]).toMatchObject({ stage: 1, offsetMs: 0 });
    expect(await (await cards()).find().toArray()).toEqual(before);
    expect(await (await getDb()).collection("review_logs").countDocuments()).toBe(1);
  });
  it("AC5 publishing a correction updates the card and keeps its schedule", async () => {
    await mine(0);
    const before = await (await cards()).findOne({});
    await publishSong({ ...song, title: "New Title" });
    const after = await (await cards()).findOne({});
    expect(after?.snapshot.title).toBe("New Title · Test Artist");
    expect(after?.srs).toEqual(before?.srs);
  });
  const text = async () =>
    (await (await cards()).find().sort({ "sourceRef.verseRef": 1 }).toArray()).map((c) => [
      c.sourceRef.verseRef.split(".")[1],
      c.snapshot.textEn,
      c.snapshot.startMs,
    ]);
  it("AC5 cards follow their sentences when a line is added at the top", async () => {
    await mine(0);
    await mine(1);
    const [first, second] = await text();
    const moved = song.lines.map((l) => ({
      ...l,
      idx: l.idx + 1,
      startMs: l.startMs + 2000,
      endMs: l.endMs + 2000,
    }));
    await publishSong({
      ...song,
      lines: [line(0, "A brand new first line", "Una primera línea nueva"), ...moved],
    });
    expect(await text()).toEqual([
      ["1", first[1], 3000], // no room for the lead-in: a line ends right before
      ["2", second[1], (second[2] as number) + 2000],
    ]);
    expect((await getSongView(song._id))?.minedUnits).toEqual([1, 2]);
  });
  it("AC5 a corrected word reaches the card; another sentence in its place does not", async () => {
    await mine(0);
    await mine(1);
    const [a, b, c] = song.lines;
    await publishSong({
      ...song,
      lines: [
        { ...a, textEn: "Lights are on the hill" },
        { ...b, textEn: "Something else entirely here" },
        c,
      ],
    });
    expect((await text()).map((t) => t[1])).toEqual([
      "Lights are on the hill",
      "Oh my\nriver home",
    ]);
  });
  it.each([
    [{ songId: "AAAAAAAAAAA", lineIdx: 99 }, "line_not_found"],
    [{ songId: "BBBBBBBBBBB", lineIdx: 0 }, "line_not_found"],
    [{ songId: "x", lineIdx: 0 }, "invalid_input"],
  ])("AC6 %j is %s and stores nothing", async (input, code) => {
    expect(await mineLyric(input, now)).toEqual({ ok: false, code });
    expect(await (await cards()).countDocuments()).toBe(0);
  });
});
