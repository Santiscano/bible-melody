// S-017: progress numbers against an in-memory MongoDB.
import { describe, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import { dayKey } from "@/server/domain/progress";
import { newSrs } from "@/server/domain/scheduler";
import { getProgress, logListening } from "@/server/services/progress";
import { setupTestDb } from "../helpers/db";

setupTestDb();
const now = new Date(2026, 0, 10, 12);
const daysAgo = (n: number, hour = 12) => new Date(2026, 0, 10 - n, hour);
const collection = async (name: string) => (await getDb()).collection(name);

describe("S-017 progress", () => {
  it("AC1 counts cards per stage, mastered apart, without suspended ones or other users", async () => {
    const card = (n: number, stage: number, over = {}, mastered = false) => ({
      userId: "owner",
      sourceRef: { chapterId: "T", verseRef: String(n) },
      suspended: false,
      srs: { ...newSrs(now), stage, mastered },
      ...over,
    });
    await (
      await collection("cards")
    ).insertMany([
      card(1, 1),
      card(2, 1),
      card(3, 2),
      card(4, 3),
      card(5, 3, {}, true),
      card(6, 1, { suspended: true }),
      card(7, 1, { userId: "other" }),
    ]);
    expect(await getProgress(now)).toMatchObject({
      stages: { 1: 2, 2: 1, 3: 1 },
      mastered: 1,
      cards: 5,
    });
  });
  it("AC2 the streak uses the server's days, also late at night", async () => {
    await (
      await collection("review_logs")
    ).insertMany([
      { userId: "owner", reviewedAt: daysAgo(0, 0) },
      { userId: "owner", reviewedAt: daysAgo(1, 23) },
      { userId: "owner", reviewedAt: daysAgo(1, 1) },
      { userId: "other", reviewedAt: daysAgo(2) },
    ]);
    expect((await getProgress(now)).streakDays).toBe(2);
  });
  it("AC3 adds up listening per day, also when two writes arrive together", async () => {
    await Promise.all(Array.from({ length: 6 }, () => logListening(30_000, now)));
    await logListening(120_000, daysAgo(1));
    await logListening(60_000, daysAgo(40));
    const progress = await getProgress(now);
    expect(progress.minutesTotal).toBe(6);
    expect(progress.days).toHaveLength(14);
    expect(progress.days.slice(-2)).toEqual([
      { day: dayKey(daysAgo(1)), minutes: 2 },
      { day: dayKey(now), minutes: 3 },
    ]);
    expect(await (await collection("listening_days")).countDocuments()).toBe(3);
  });
  it.each([0, -5, 1.5, "1000", null, 86_400_001])(
    "AC5 refuses %j and stores nothing",
    async (ms) => {
      expect(await logListening(ms, now)).toBe(false);
      expect(await (await collection("listening_days")).countDocuments()).toBe(0);
    },
  );
  it("AC4 with no data everything is zero", async () => {
    expect(await getProgress(now)).toMatchObject({ cards: 0, streakDays: 0, minutesTotal: 0 });
  });
});
