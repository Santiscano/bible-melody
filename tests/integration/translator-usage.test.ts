// S-035 T1 (AC4, AC8): the daily cap and the global not-before live in MongoDB, so a restart or a
// second process cannot spend more of the free tier than the owner allowed.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/server/db/client";
import { setupTestDb } from "../helpers/db";
import { NEXT_PACIFIC_MIDNIGHT, NOW, loadGate, loadUsage } from "../helpers/gemini-fake";

setupTestDb();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("S-035 AC8 daily cap in translator_usage", () => {
  it("AC8 reserves calls up to the cap on one Pacific day and refuses the next one", async () => {
    const { reserveDailyCall } = await loadUsage();
    expect(await reserveDailyCall("2026-12-19", 2)).toBe(true);
    expect(await reserveDailyCall("2026-12-19", 2)).toBe(true);
    expect(await reserveDailyCall("2026-12-19", 2)).toBe(false);
    expect(await reserveDailyCall("2026-12-19", 2)).toBe(false);
  });
  it("AC8 a new Pacific day starts again from zero", async () => {
    const { reserveDailyCall } = await loadUsage();
    await reserveDailyCall("2026-12-19", 1);
    expect(await reserveDailyCall("2026-12-19", 1)).toBe(false);
    expect(await reserveDailyCall("2026-12-20", 1)).toBe(true);
  });
  it.each([0, -1])(
    "AC8 a cap of %i never reserves a call, not even the first of a day",
    async (cap) => {
      const { reserveDailyCall } = await loadUsage();
      expect(await reserveDailyCall("2026-12-19", cap)).toBe(false);
      expect(await reserveDailyCall("2026-12-19", cap)).toBe(false);
    },
  );
  it("AC8 concurrent reservations never go over the cap", async () => {
    const { reserveDailyCall } = await loadUsage();
    const results = await Promise.all(
      Array.from({ length: 12 }, () => reserveDailyCall("2026-12-19", 5)),
    );
    expect(results.filter(Boolean)).toHaveLength(5);
  });
});

describe("S-035 AC4 global not-before", () => {
  it("AC4 is empty at first and keeps the latest instant, never moving earlier", async () => {
    const { getNotBefore, pushNotBefore } = await loadUsage();
    expect(await getNotBefore()).toBeNull();
    const later = new Date(NOW.getTime() + 120_000);
    await pushNotBefore(later);
    await pushNotBefore(new Date(NOW.getTime() + 30_000));
    expect(await getNotBefore()).toEqual(later);
    const latest = new Date(NOW.getTime() + 600_000);
    await pushNotBefore(latest);
    expect(await getNotBefore()).toEqual(latest);
  });
});

describe("S-039 the wait keeps its cause", () => {
  it("AC1 AC2 the cause stored is the one of the latest instant; without one it is the quota", async () => {
    const { getWait, pushNotBefore } = await import("@/server/repositories/translator-usage");
    const at = (s: number) => new Date(NOW.getTime() + s * 1000);
    await pushNotBefore(at(60), "translatorUnavailable");
    expect(await getWait()).toEqual({ until: at(60), reason: "translatorUnavailable" });
    await pushNotBefore(at(30), "translatorQuotaExceeded"); // earlier: changes nothing
    expect(await getWait()).toEqual({ until: at(60), reason: "translatorUnavailable" });
    await pushNotBefore(at(90), "translatorQuotaExceeded");
    expect(await getWait()).toEqual({ until: at(90), reason: "translatorQuotaExceeded" });
  });
  it("AC2 a wait stored before S-039 (no cause) reads as the quota", async () => {
    const { getWait } = await import("@/server/repositories/translator-usage");
    const until = new Date(NOW.getTime() + 5000);
    await (
      await getDb()
    )
      .collection("translator_usage")
      .insertOne({ _id: "gemini:notBefore" as never, until });
    expect(await getWait()).toEqual({ until, reason: "translatorQuotaExceeded" });
  });
});

describe("S-035 AC4 + AC8 the gate decides before any request leaves", () => {
  it("AC8 reserveCall allows `cap` calls per Pacific day, then names the cap and the next midnight", async () => {
    vi.stubEnv("GEMINI_API_KEY", "dummy");
    vi.stubEnv("GEMINI_LYRICS_OPT_IN", "yes");
    vi.stubEnv("GEMINI_DAILY_CALL_CAP", "2");
    const { translatorGate } = await loadGate();
    expect(await translatorGate.reserveCall()).toEqual({ ok: true });
    expect(await translatorGate.reserveCall()).toEqual({ ok: true });
    expect(await translatorGate.reserveCall()).toEqual({
      ok: false,
      reason: "translatorDailyCapReached",
      retryAfter: NEXT_PACIFIC_MIDNIGHT,
    });
    vi.setSystemTime(new Date(NEXT_PACIFIC_MIDNIGHT.getTime() + 1000));
    expect(await translatorGate.reserveCall()).toEqual({ ok: true });
  });
  it("AC4 reserveCall refuses inside the not-before window without spending the cap, and allows after it", async () => {
    vi.stubEnv("GEMINI_API_KEY", "dummy");
    vi.stubEnv("GEMINI_LYRICS_OPT_IN", "yes");
    vi.stubEnv("GEMINI_DAILY_CALL_CAP", "1");
    const { translatorGate } = await loadGate();
    const until = new Date(NOW.getTime() + 37_000);
    await translatorGate.setNotBefore(until);
    expect(await translatorGate.reserveCall()).toEqual({
      ok: false,
      reason: "translatorQuotaExceeded",
      retryAfter: until,
    });
    vi.setSystemTime(new Date(until.getTime() + 1));
    expect(await translatorGate.reserveCall()).toEqual({ ok: true }); // the cap was untouched
  });
});
