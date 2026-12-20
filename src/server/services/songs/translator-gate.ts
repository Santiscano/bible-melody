import "server-only";
import {
  getNotBefore,
  pushNotBefore,
  reserveDailyCall,
  getDailyCalls,
} from "../../repositories/translator-usage";
import { geminiConfig, nextPacificMidnight, pacificDay } from "./gemini-config";

// The one place that decides whether a Gemini call may leave the server (ADR-0011): calls run one
// at a time, at least GAP_MS apart; nothing leaves before the global not-before; the daily cap is
// reserved before each request. No retry loop lives here.
export { nextPacificMidnight, pacificDay };

export const GAP_MS = 6_000;

export type ReserveResult =
  | { ok: true }
  | {
      ok: false;
      reason: "translatorQuotaExceeded" | "translatorDailyCapReached";
      retryAfter: Date;
    };

let gapMs = GAP_MS;
let tail: Promise<unknown> = Promise.resolve();
let lastEnd = Number.NEGATIVE_INFINITY;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Resets the queue; tests pass `gapMs: 0` so the 6 s spacing does not slow them. */
export function resetTranslatorGateForTests(options: { gapMs?: number } = {}) {
  gapMs = options.gapMs ?? GAP_MS;
  tail = Promise.resolve();
  lastEnd = Number.NEGATIVE_INFINITY;
}

/** Why a call may not leave right now, without spending anything. */
async function blocked(now: Date): Promise<Exclude<ReserveResult, { ok: true }> | null> {
  const notBefore = await getNotBefore();
  if (notBefore && notBefore > now)
    return { ok: false, reason: "translatorQuotaExceeded", retryAfter: notBefore };
  return null;
}

export const translatorGate = {
  /** Serial queue: one task at a time, the next one starts `gapMs` after the previous ended. */
  run<T>(task: () => Promise<T>): Promise<T> {
    const result = tail.then(async () => {
      const wait = lastEnd + gapMs - Date.now();
      if (wait > 0) await sleep(wait);
      try {
        return await task();
      } finally {
        lastEnd = Date.now();
      }
    });
    tail = result.catch(() => {});
    return result;
  },

  /** Checks the global not-before, then reserves one call of the daily cap. */
  async reserveCall(): Promise<ReserveResult> {
    const now = new Date();
    const wait = await blocked(now);
    if (wait) return wait;
    const config = geminiConfig();
    const cap = config?.cap ?? 0;
    if (!(await reserveDailyCall(pacificDay(now), cap)))
      return {
        ok: false,
        reason: "translatorDailyCapReached",
        retryAfter: nextPacificMidnight(now),
      };
    return { ok: true };
  },

  /** Like `reserveCall` but spends nothing: the owner-triggered endpoint asks before claiming. */
  async check(): Promise<ReserveResult> {
    const now = new Date();
    const wait = await blocked(now);
    if (wait) return wait;
    const cap = geminiConfig()?.cap ?? 0;
    if ((await getDailyCalls(pacificDay(now))) >= cap)
      return {
        ok: false,
        reason: "translatorDailyCapReached",
        retryAfter: nextPacificMidnight(now),
      };
    return { ok: true };
  },

  /** Never moves the global not-before earlier. */
  setNotBefore(until: Date): Promise<void> {
    return pushNotBefore(until);
  },
};
