// S-038 AC3 + AC5 + AC6: `progressOf` turns the API's status answer into one step for the page.
import { describe, expect, it } from "vitest";
import type { SongStatusAnswer, SongTranslationReason } from "@/schemas/songs";
import { progressOf } from "@/server/services/songs/progress";

const ID = "abcDEF12_-x";
const NOW = new Date("2026-12-19T20:00:00.000Z");
const answer = (over: Partial<SongStatusAnswer> & Pick<SongStatusAnswer, "status">) =>
  ({ songId: ID, ...over }) as SongStatusAnswer;

describe("S-038 AC3 progressOf follows the status", () => {
  it("AC3 ingested -> fetching", () => {
    expect(progressOf(answer({ status: "ingested" }), false, NOW)).toEqual({
      step: "fetching",
      songId: ID,
    });
  });
  it("AC3 pendingTranslation + translating -> translating", () => {
    expect(
      progressOf(answer({ status: "pendingTranslation", translating: true }), true, NOW),
    ).toEqual({ step: "translating", songId: ID });
  });
  it("AC3 pendingTranslation with a translator and no reason yet -> translating", () => {
    expect(progressOf(answer({ status: "pendingTranslation", lineCount: 10 }), true, NOW)).toEqual({
      step: "translating",
      songId: ID,
    });
  });
  it("AC3 published -> published with the song page link", () => {
    expect(progressOf(answer({ status: "published", lineCount: 10 }), false, NOW)).toEqual({
      step: "published",
      songId: ID,
      href: `/songs/${ID}`,
    });
  });
  it("AC3 the view type carries ids and codes only: no lyric, title or Spanish key", () => {
    for (const a of [
      answer({ status: "ingested" }),
      answer({ status: "published", lineCount: 10 }),
      answer({ status: "pendingTranslation", reason: "translatorUnavailable" }),
      answer({ status: "failed", reason: "internalError" }),
    ]) {
      const keys = Object.keys(progressOf(a, true, NOW));
      for (const key of keys)
        expect([
          "step",
          "songId",
          "href",
          "reason",
          "translatorConfigured",
          "retryAfter",
          "canRetry",
        ]).toContain(key);
    }
  });
});

describe("S-038 AC5 failed", () => {
  it.each(["lyricsUnavailable", "videoUnavailable", "interrupted", "internalError"] as const)(
    "AC5 failed / %s can be retried",
    (reason) => {
      expect(progressOf(answer({ status: "failed", reason }), false, NOW)).toEqual({
        step: "failed",
        songId: ID,
        reason,
        canRetry: true,
      });
    },
  );
  it("AC5 failed / lyricsNotFound cannot be retried as is (another LRCLIB id is needed)", () => {
    expect(progressOf(answer({ status: "failed", reason: "lyricsNotFound" }), false, NOW)).toEqual({
      step: "failed",
      songId: ID,
      reason: "lyricsNotFound",
      canRetry: false,
    });
  });
});

describe("S-038 AC6 waiting for the translation", () => {
  const reasons: SongTranslationReason[] = [
    "translationInvalid",
    "translatorQuotaExceeded",
    "translatorUnavailable",
    "translatorDailyCapReached",
    "translationInterrupted",
  ];
  it.each(reasons)("AC6 pendingTranslation / %s -> waiting with that reason", (reason) => {
    expect(
      progressOf(answer({ status: "pendingTranslation", lineCount: 10, reason }), true, NOW),
    ).toEqual({ step: "waiting", songId: ID, reason, translatorConfigured: true });
  });
  it("AC6 retryAfter is passed through untouched", () => {
    const retryAfter = "2026-12-19T20:00:37.000Z";
    expect(
      progressOf(
        answer({ status: "pendingTranslation", reason: "translatorQuotaExceeded", retryAfter }),
        true,
        NOW,
      ),
    ).toEqual({
      step: "waiting",
      songId: ID,
      reason: "translatorQuotaExceeded",
      translatorConfigured: true,
      retryAfter,
    });
  });
  it("AC6 no automatic translator -> waiting, translatorConfigured false, no reason", () => {
    expect(progressOf(answer({ status: "pendingTranslation", lineCount: 10 }), false, NOW)).toEqual(
      { step: "waiting", songId: ID, translatorConfigured: false },
    );
  });
  it("AC6 a translation reason never shows up as a failed step", () => {
    const p = progressOf(
      answer({ status: "pendingTranslation", reason: "translatorUnavailable" }),
      true,
      NOW,
    );
    expect(p.step).toBe("waiting");
  });
});
