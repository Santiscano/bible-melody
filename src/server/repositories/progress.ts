import "server-only";
import type { Stage } from "@/schemas/learning";
import { cards, listeningDays, reviewLogs } from "../db/collections";

export type StageCount = { stage: Stage; mastered: boolean; count: number };

export async function countCardsByStage(userId: string): Promise<StageCount[]> {
  return (await cards())
    .aggregate<StageCount>([
      { $match: { userId, suspended: false } },
      {
        $group: {
          _id: { stage: "$srs.stage", mastered: "$srs.mastered" },
          count: { $sum: 1 },
        },
      },
      { $project: { _id: 0, stage: "$_id.stage", mastered: "$_id.mastered", count: 1 } },
    ])
    .toArray();
}

/** Days with at least one review, as `YYYY-MM-DD` in the given time zone. */
export async function findReviewDays(userId: string, timezone: string): Promise<string[]> {
  const days = await (
    await reviewLogs()
  )
    .aggregate<{ _id: string }>([
      { $match: { userId } },
      { $group: { _id: { $dateToString: { date: "$reviewedAt", format: "%Y-%m-%d", timezone } } } },
    ])
    .toArray();
  return days.map((d) => d._id);
}

export async function addListening(userId: string, day: string, ms: number): Promise<void> {
  const collection = await listeningDays();
  const add = () =>
    collection.updateOne(
      { _id: `${userId}:${day}` },
      { $inc: { ms }, $setOnInsert: { userId, day } },
      { upsert: true },
    );
  try {
    await add();
  } catch (error) {
    // Two first writes of the day: the loser finds the document there.
    if ((error as { code?: number }).code !== 11000) throw error;
    await add();
  }
}

/** Milliseconds listened per day. One small document per day: a year is under 400. */
export async function findListening(userId: string): Promise<Map<string, number>> {
  // By `_id` prefix, so no other index is needed (`;` is the character after `:`).
  const found = await (
    await listeningDays()
  )
    .find({ _id: { $gte: `${userId}:`, $lt: `${userId};` } })
    .toArray();
  return new Map(found.map((d) => [d.day, d.ms]));
}
