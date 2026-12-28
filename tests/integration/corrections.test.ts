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
const timesOf = (ref: string) => {
  const { startMs, endMs } = chapter.verses.find((v) => v.ref === ref) ?? chapter.verses[0];
  return { startMs, endMs };
};
const timing = (startMs: number, endMs: number, verseRef = "JHN.1.2") =>
  saveVerseTiming({ chapterId: id, verseRef, startMs, endMs, shown: timesOf(verseRef) });
const [first] = chapter.verses;
const spanish = ["La barca pequeña", "salió temprano."];
const shown = first.phrasePairs.map((p) => p.es);
const text = { id, key: first.ref, textEn: first.textEn, spanish, shown };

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
  it("an older page cannot undo the other edge", async () => {
    await timing(3500, 5700);
    expect(await timing(3300, 5500)).toEqual({ ok: false, code: "stale" });
    expect((await findChapter(id))?.verses[1]).toMatchObject({ startMs: 3500, endMs: 5700 });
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
    const { textEn, textEs } = song.lines[0];
    const input = { id: song._id, key: "3", textEn, spanish: [es], shown: [textEs] };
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
  it("AC2 approving only marks the verse as reviewed", async () => {
    expect(await saveVerseTranslation({ ...text, spanish: shown }, now)).toMatchObject({
      ok: true,
    });
    const [saved, ...rest] = (await findChapter(id))!.verses;
    expect(saved).toEqual({ ...first, translation: { ...first.translation, reviewed: true } });
    expect(rest).toEqual(chapter.verses.slice(1));
  });
  it("AC2 approving on an older page does not bring the old Spanish back", async () => {
    await saveVerseTranslation(text, now);
    const stale = { ok: false, code: "stale" };
    expect(await saveVerseTranslation({ ...text, spanish: shown }, now)).toEqual(stale);
    expect((await findChapter(id))?.verses[0].textEs).toBe("La barca pequeña salió temprano.");

    const { textEn } = song.lines[0];
    const old = ["Otra cosa"];
    const line = { id: song._id, key: "0", textEn, spanish: old, shown: old };
    expect(await saveLyricTranslation(line, now)).toEqual(stale);
  });
  it("sending the same change again works, and refreshes the cards", async () => {
    await mineVerse({ chapterId: id, verseRef: first.ref }, now);
    await saveVerseTranslation(text, now);
    // The first answer was lost before the cards were refreshed.
    await (
      await getDb()
    )
      .collection("cards")
      .updateOne({}, { $set: { "snapshot.textEs": "Viejo" } });
    expect(await saveVerseTranslation(text, now)).toMatchObject({ ok: true });
    expect((await card())?.snapshot.textEs).toBe("La barca pequeña salió temprano.");

    const { startMs, endMs } = first;
    const move = {
      chapterId: id,
      verseRef: first.ref,
      startMs: startMs + 100,
      endMs,
      shown: { startMs, endMs },
    };
    expect(await saveVerseTiming(move)).toMatchObject({ ok: true });
    expect(await saveVerseTiming(move)).toMatchObject({ ok: true });

    const { textEn, textEs } = song.lines[0];
    const spanish = ["Canta una canción serena esta noche"];
    const line = { id: song._id, key: "0", textEn, spanish, shown: [textEs] };
    expect(await saveLyricTranslation(line, now)).toMatchObject({ ok: true });
    expect(await saveLyricTranslation(line, now)).toMatchObject({ ok: true });
  });
  it("AC5 a correction saved while the chapter is being published is kept", async () => {
    const saves = Array.from({ length: 4 }, () => publishChapter(version, chapter));
    const saved = await saveVerseTranslation(text, now);
    await Promise.all(saves);
    expect(saved.ok).toBe(true);
    expect((await findChapter(id))?.verses[0].textEs).toBe("La barca pequeña salió temprano.");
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
