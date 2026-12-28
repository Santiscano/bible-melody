import "server-only";
import { LogListeningInput, type ProgressView } from "@/schemas/learning";
import { dayKey, lastDays, streak } from "../domain/progress";
import {
  addListening,
  countCardsByStage,
  findListening,
  findReviewDays,
} from "../repositories/progress";
import { OWNER_ID } from "./user";

const CHART_DAYS = 14;
const minutes = (ms: number) => Math.round(ms / 60_000);

export async function getProgress(now: Date): Promise<ProgressView> {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  const [counts, reviewDays, listening] = await Promise.all([
    countCardsByStage(OWNER_ID),
    findReviewDays(OWNER_ID, timeZone),
    findListening(OWNER_ID),
  ]);
  const total = (keep: (c: (typeof counts)[number]) => boolean) =>
    counts.filter(keep).reduce((sum, c) => sum + c.count, 0);
  return {
    stages: {
      1: total((c) => c.stage === 1),
      2: total((c) => c.stage === 2),
      3: total((c) => c.stage === 3 && !c.mastered),
    },
    mastered: total((c) => c.stage === 3 && c.mastered),
    cards: total(() => true),
    streakDays: streak(new Set(reviewDays), now),
    minutesTotal: minutes([...listening.values()].reduce((a, b) => a + b, 0)),
    days: lastDays(now, CHART_DAYS).map((day) => ({
      day,
      minutes: minutes(listening.get(day) ?? 0),
    })),
  };
}

export async function logListening(input: unknown, now: Date): Promise<boolean> {
  const parsed = LogListeningInput.safeParse(input);
  if (!parsed.success) return false;
  await addListening(OWNER_ID, dayKey(now), parsed.data);
  return true;
}
