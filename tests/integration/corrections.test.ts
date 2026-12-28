// S-015 S-016 against an in-memory MongoDB. Texts are INVENTED.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import { findChapter, publishChapter } from "@/server/repositories/chapters";
import { findFullSong, publishSong } from "@/server/repositories/songs";
import {
  getChapterEdit,
  getSongEdit,
  saveLyricTranslation,
  saveVerseTiming,
  saveVerseTranslation,
} from "@/server/services/corrections";
import { mineLyric, mineVerse } from "@/server/services/learning";
import { chapter, song as base, version } from "../helpers/fixtures";
import { setupTestDb } from "../helpers/db";

setupTestDb();
const now = new Date("2026-01-10T12:00:00Z");
const id = chapter._id;
const song = {
  ...base,
  lines: [...base.lines, { ...base.lines[0], idx: 3, startMs: 7000, endMs: 9000 }],
};
const card = async () => (await getDb()).collection("cards").findOne({});
const timing = (startMs: number, endMs: number, verseRef = "JHN.1.2") =>
  saveVerseTiming({ chapterId: id, verseRef, startMs, endMs });
const [first] = chapter.verses;
const spanish = ["La barca pequeña", "salió temprano."];
const text = { id, key: first.ref, textEn: first.textEn, spanish };

beforeEach(async () => {
  await publishChapter(version, chapter);
  await publishSong(song);
});

describe("S-015 timing corrections", () => {
  it("AC2 saves the times, updates the card and keeps its schedule", async () => {
    await mineVerse({ chapterId: id, verseRef: "JHN.1.2" }, now);
    const before = await card();
    expect(await timing(3300, 5700)).toMatchObject({ ok: true });
    const after = await card();
    expect(after?.snapshot).toMatchObject({ startMs: 3150, endMs: 5920 });
    expect(after?.srs).toEqual(before?.srs);
    expect((await getChapterEdit(id))?.items[1]).toMatchObject({ startMs: 3300, endMs: 5700 });
  });
  it("AC5 publishing the chapter again keeps them", async () => {
    await timing(3300, 5700);
    await publishChapter(version, chapter);
    expect((await findChapter(id))?.verses[1]).toMatchObject({ startMs: 3300, endMs: 5700 });
  });
  it("two saves at once both stay", async () => {
    const results = await Promise.all([timing(3300, 5500), timing(6100, 8100, "JHN.1.3")]);
    expect(results.every((r) => r.ok)).toBe(true);
    const saved = (await findChapter(id))!.verses.map((v) => v.startMs);
    expect(saved).toEqual([1000, 3300, 6100]);
  });
  it("AC4 refuses bad input and stores nothing", async () => {
    expect(await timing(3500, 3600)).toEqual({ ok: false, code: "bad_times" });
    expect(await timing(5000, 4000)).toEqual({ ok: false, code: "invalid_input" });
    expect(await timing(1, 1000, "JHN.1.9")).toEqual({ ok: false, code: "verse_not_found" });
    expect(await findChapter(id)).toEqual(chapter);
  });
});

describe("S-016 translation corrections", () => {
  it("AC3 AC5 a verse: saved, in the card, and kept when published again", async () => {
    await mineVerse({ chapterId: id, verseRef: first.ref }, now);
    const result = await saveVerseTranslation(text, now);
    expect(result).toMatchObject({
      ok: true,
      items: [{ reviewed: true }, { reviewed: false }, {}],
    });
    await publishChapter(version, chapter);
    expect((await findChapter(id))?.verses[0].textEs).toBe("La barca pequeña salió temprano.");
    expect((await card())?.snapshot.textEs).toBe("La barca pequeña salió temprano.");
  });
  it("AC3 AC5 a song: every repeat of the line changes, its card too, and it is kept", async () => {
    await mineLyric({ songId: song._id, lineIdx: 3 }, now);
    const es = "Canta una canción serena esta noche";
    const input = { id: song._id, key: "3", textEn: song.lines[0].textEn, spanish: [es] };
    expect(await saveLyricTranslation(input, now)).toMatchObject({ ok: true });
    await publishSong(song);
    expect((await findFullSong(song._id))?.lines.map((l) => l.textEs === es)).toEqual([
      true,
      false,
      false,
      true,
    ]);
    expect((await card())?.snapshot.textEs).toBe(es);
    expect((await getSongEdit(song._id))?.items.map((i) => i.reviewed)).toEqual([
      true,
      false,
      false,
      true,
    ]);
  });
  it("AC4 refuses broken rules, other English and unknown ids, and stores nothing", async () => {
    expect(await saveVerseTranslation({ ...text, spanish: ["[x]", "y"] }, now)).toMatchObject({
      ok: false,
      code: "broken_rules",
    });
    const notFound = { ok: false, code: "verse_not_found" };
    expect(await saveVerseTranslation({ ...text, textEn: "Old English" }, now)).toEqual(notFound);
    expect(await saveVerseTranslation({ ...text, id: "NOPE" }, now)).toEqual(notFound);
    expect(await saveVerseTranslation({ ...text, spanish: ["", " "] }, now)).toEqual({
      ok: false,
      code: "invalid_input",
    });
    expect(await saveLyricTranslation({ ...text, key: "99" }, now)).toEqual({
      ok: false,
      code: "line_not_found",
    });
    expect(await findChapter(id)).toEqual(chapter);
  });
});
