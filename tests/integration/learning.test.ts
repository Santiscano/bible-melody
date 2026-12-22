import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/server/db/client";
import { ensureIndexes } from "@/server/db/indexes";
import { listChapters, publishChapter } from "@/server/repositories/chapters";
import { getChapterView } from "@/server/services/content";
import { getReviewSession, gradeCard, mineVerse } from "@/server/services/learning";
import { chapter, version } from "../helpers/fixtures";
import { resetJar, signInAs } from "../helpers/auth";
import { setupTestDb } from "../helpers/db";

// S-018 AC16: the Server Actions need a session (cookie jar stand-in).
vi.mock("next/headers", async () => (await import("../helpers/auth")).nextHeadersMock);

setupTestDb();
const now = new Date("2026-01-10T12:00:00Z");
const later = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
const verse = (n: number) => ({ chapterId: chapter._id, verseRef: `JHN.1.${n}` });
const count = async (name: string) => (await getDb()).collection(name).countDocuments();

beforeEach(() => publishChapter(version, chapter));

describe("S-001 AC4 indexes", () => {
  it("is idempotent and creates the ADR-0008 indexes", async () => {
    await ensureIndexes();
    const indexes = await (await getDb()).collection("cards").indexes();
    expect(indexes).toContainEqual(expect.objectContaining({ key: { userId: 1, "srs.dueAt": 1 } }));
    expect(indexes).toContainEqual(
      expect.objectContaining({
        key: { userId: 1, "sourceRef.chapterId": 1, "sourceRef.verseRef": 1 },
        unique: true,
      }),
    );
  });
});

describe("S-007 mine a verse", () => {
  it("AC1 creates a stage 1 card with a snapshot", async () => {
    expect(await mineVerse(verse(2), now)).toEqual({ ok: true, created: true });
    const card = await (await getDb()).collection("cards").findOne({});
    const v = chapter.verses[1];
    expect(card).toMatchObject({
      kind: "verse",
      srs: { stage: 1 },
      snapshot: {
        title: "Juan 1:2",
        textEn: v.textEn,
        textEs: v.textEs,
        audioUrl: chapter.audio.url,
      },
    });
    // The clip is padded but stays between the neighbouring verses.
    expect(card?.snapshot).toMatchObject({ startMs: 3350, endMs: 5750 });
    expect((await getChapterView(chapter._id))?.minedRefs).toEqual(["JHN.1.2"]);
  });
  it("AC2 keeps one card when mined twice, even at the same time", async () => {
    const results = await Promise.all([mineVerse(verse(1), now), mineVerse(verse(1), now)]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results.filter((r) => r.ok && r.created)).toHaveLength(1);
    expect(await count("cards")).toBe(1);
  });
  it("AC2 does not reset a card that was already reviewed", async () => {
    await mineVerse(verse(1), now);
    const [card] = (await getReviewSession(now)).cards;
    await gradeCard(
      { cardId: card.id, expectedReps: 0, rating: 3, hintUsed: false, elapsedMs: 1 },
      now,
    );
    await mineVerse(verse(1), later(1));
    const doc = await (await getDb()).collection("cards").findOne({});
    expect(doc?.srs.fsrs.reps).toBe(1);
  });
  it("AC3 rejects unknown verses and malformed input", async () => {
    expect(await mineVerse(verse(99), now)).toEqual({ ok: false, code: "verse_not_found" });
    expect(await mineVerse({ chapterId: { $ne: "" }, verseRef: "x" }, now)).toEqual({
      ok: false,
      code: "invalid_input",
    });
    expect(await count("cards")).toBe(0);
  });
});

describe("S-009 review session", () => {
  const grade = (card: { id: string; reps: number }, rating: number, at = now) =>
    gradeCard(
      { cardId: card.id, expectedReps: card.reps, rating, hintUsed: false, elapsedMs: 900 },
      at,
    );

  it("AC4 stores the schedule and one log, and returns the card when it is due again soon", async () => {
    await mineVerse(verse(1), now);
    const [card] = (await getReviewSession(now)).cards;
    expect(card).toMatchObject({ stage: 1, reps: 0, verseRef: "JHN.1.1" });
    const result = await grade(card, 3);
    expect(result).toMatchObject({
      ok: true,
      repeat: { id: card.id, reps: 1 },
      nextReviewMinutes: 10,
    });
    const log = await (await getDb()).collection("review_logs").findOne({});
    expect(log).toMatchObject({
      rating: 3,
      stageAtReview: 1,
      hintUsed: false,
      wasNew: true,
      elapsedMs: 900,
    });
    expect((await getReviewSession(now)).cards).toEqual([]);
    expect((await getReviewSession(later(60))).cards).toHaveLength(1);
  });
  it("AC4 does not repeat a card scheduled for another day", async () => {
    await mineVerse(verse(1), now);
    const [card] = (await getReviewSession(now)).cards;
    expect(await grade(card, 4)).toMatchObject({ ok: true, repeat: null });
  });
  it("AC6 stores only the first of two grades from the same screen", async () => {
    await mineVerse(verse(1), now);
    const [card] = (await getReviewSession(now)).cards;
    const results = await Promise.all([grade(card, 3), grade(card, 1)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toEqual({ ok: false, code: "stale_card" });
    expect(await count("review_logs")).toBe(1);
  });
  it("AC6 rejects a grade sent minutes later from a stale screen", async () => {
    await mineVerse(verse(1), now);
    const [card] = (await getReviewSession(now)).cards;
    await grade(card, 3);
    expect(await grade(card, 1, later(5))).toEqual({ ok: false, code: "stale_card" });
    expect(await count("review_logs")).toBe(1);
  });
  it("applies the daily review limit and skips suspended cards", async () => {
    for (const n of [1, 2, 3]) await mineVerse(verse(n), now);
    const cards = (await getDb()).collection("cards");
    for (const c of (await getReviewSession(now)).cards) await grade(c, 3);
    await cards.updateOne({ "sourceRef.verseRef": "JHN.1.1" }, { $set: { suspended: true } });
    const t = later(60);
    expect((await getReviewSession(t)).cards).toHaveLength(2);
    await (
      await getDb()
    )
      .collection<{ _id: string; value: unknown }>("app_config")
      .insertOne({ _id: "learning", value: { maxReviewsPerDay: 1 } });
    expect((await getReviewSession(t)).cards).toHaveLength(1);
  });
  it("applies the daily limit of new cards and the stored configuration", async () => {
    for (const n of [1, 2, 3]) await mineVerse(verse(n), later(n));
    await (
      await getDb()
    )
      .collection<{ _id: string; value: unknown }>("app_config")
      .insertOne({ _id: "learning", value: { newPerDay: 2 } });
    const t = later(10);
    const first = (await getReviewSession(t)).cards;
    expect(first.map((c) => c.verseRef)).toEqual(["JHN.1.1", "JHN.1.2"]);
    await grade(first[0], 4, t);
    expect((await getReviewSession(t)).cards.map((c) => c.verseRef)).toEqual(["JHN.1.2"]);
  });
  it("rejects invalid grades and unknown cards", async () => {
    expect(await grade({ id: "zz", reps: 0 }, 3)).toEqual({ ok: false, code: "invalid_input" });
    expect(await grade({ id: "a".repeat(24), reps: 0 }, 9)).toEqual({
      ok: false,
      code: "invalid_input",
    });
    expect(await grade({ id: "a".repeat(24), reps: 0 }, 3)).toEqual({
      ok: false,
      code: "stale_card",
    });
  });
  it("S-019 AC2 corrections reach the saved cards of that chapter, without touching progress", async () => {
    await mineVerse(verse(1), now);
    const cards = (await getDb()).collection("cards");
    const [{ _id, ...copy }] = await cards.find().toArray();
    const other = { chapterId: "OTHER:JHN.1", verseRef: "JHN.1.1" };
    await cards.insertOne({ ...copy, sourceRef: other });

    const verses = chapter.verses.map((v, i) =>
      i === 0 ? { ...v, endMs: v.endMs - 500, textEs: "Texto corregido." } : v,
    );
    await publishChapter(version, { ...chapter, verses });
    const after = await cards.findOne({ _id });
    expect(after?.snapshot.endMs).toBeLessThan(copy.snapshot.endMs);
    expect(after?.snapshot.textEs).toBe("Texto corregido.");
    expect(after?.srs).toEqual(copy.srs);
    expect((await cards.findOne({ sourceRef: other }))?.snapshot).toEqual(copy.snapshot);
  });
});

describe("S-020 AC2 chapter list", () => {
  it("follows the order of the book, with chapter 10 after chapter 2", async () => {
    for (const n of [10, 2])
      await publishChapter(version, { ...chapter, _id: `TEST:JHN.${n}`, ref: `JHN.${n}` });
    expect((await listChapters()).map((c) => c.ref)).toEqual(["JHN.1", "JHN.2", "JHN.10"]);
  });
});

describe("S-018 AC16 learning data is unchanged by login", () => {
  it.each(["admin", "user"] as const)(
    "AC16 a signed-in %s mines and grades into the same OWNER_ID data",
    async (role) => {
      resetJar();
      await signInAs(role);
      const { mineVerseAction } = await import("@/app/(app)/read/[version]/[chapter]/actions");
      const { gradeCardAction } = await import("@/app/(app)/review/actions");
      expect(await mineVerseAction(verse(1))).toEqual({ ok: true, created: true });
      const db = await getDb();
      const card = await db.collection("cards").findOne({});
      expect(card).toMatchObject({ userId: "owner", sourceRef: { verseRef: "JHN.1.1" } });
      const graded = await gradeCardAction({
        cardId: String(card?._id),
        expectedReps: 0,
        rating: 3,
        hintUsed: false,
        elapsedMs: 1500,
      });
      expect(graded).toMatchObject({ ok: true });
      expect(await db.collection("review_logs").find({}).toArray()).toEqual([
        expect.objectContaining({ userId: "owner" }),
      ]);
      expect(await db.collection("cards").distinct("userId")).toEqual(["owner"]);
    },
  );
  it("AC16 two different users share the one deck: no per-user split", async () => {
    const { mineVerseAction } = await import("@/app/(app)/read/[version]/[chapter]/actions");
    resetJar();
    await signInAs("admin");
    await mineVerseAction(verse(1));
    resetJar();
    await signInAs("user");
    expect(await mineVerseAction(verse(1))).toEqual({ ok: true, created: false }); // already in the deck
    expect(await count("cards")).toBe(1);
  });
  it("AC16 no migration: the existing collections get no new fields and no user link", async () => {
    resetJar();
    await signInAs("admin");
    const { mineVerseAction } = await import("@/app/(app)/read/[version]/[chapter]/actions");
    await mineVerseAction(verse(2));
    const card = await (await getDb()).collection("cards").findOne({});
    expect(Object.keys(card ?? {})).not.toContain("ownerId");
    expect(JSON.stringify(card)).not.toMatch(/admin|@example/);
  });
});
