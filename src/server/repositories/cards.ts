import "server-only";
import { ObjectId, type WithId } from "mongodb";
import type { CardDoc, ReviewLogDoc, Srs } from "@/schemas/learning";
import { cards, reviewLogs } from "../db/collections";

export type StoredCard = WithId<CardDoc>;

/** Inserts the card unless the verse already has one. Returns true when it was created. */
export async function insertCardOnce(card: CardDoc): Promise<boolean> {
  try {
    await (await cards()).insertOne({ ...card });
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === 11000) return false;
    throw error;
  }
}

export async function findMinedRefs(userId: string, chapterId: string): Promise<string[]> {
  const found = await (
    await cards()
  )
    .find(
      { userId, "sourceRef.chapterId": chapterId },
      { projection: { _id: 0, "sourceRef.verseRef": 1 } },
    )
    .toArray();
  return found.map((c) => c.sourceRef.verseRef);
}

export async function findDueCards(userId: string, now: Date): Promise<StoredCard[]> {
  return (await cards())
    .find({ userId, "srs.dueAt": { $lte: now }, suspended: false })
    .sort({ "srs.dueAt": 1 })
    .toArray();
}

/** Up to `limit` active cards, the most due first. */
export async function findActiveCards(userId: string, limit: number): Promise<StoredCard[]> {
  return (await cards())
    .find({ userId, suspended: false })
    .sort({ "srs.dueAt": 1 })
    .limit(limit)
    .toArray();
}

export async function findNextDueAt(userId: string): Promise<Date | null> {
  const next = await (
    await cards()
  )
    .find({ userId, suspended: false }, { projection: { "srs.dueAt": 1 } })
    .sort({ "srs.dueAt": 1 })
    .limit(1)
    .next();
  return next?.srs.dueAt ?? null;
}

export async function findCard(userId: string, id: string): Promise<StoredCard | null> {
  return (await cards()).findOne({ _id: new ObjectId(id), userId });
}

/** Saves the new schedule only if nobody reviewed the card in the meantime. */
export async function updateSrs(card: StoredCard, srs: Srs): Promise<boolean> {
  const result = await (
    await cards()
  ).updateOne({ _id: card._id, "srs.fsrs.reps": card.srs.fsrs.reps }, { $set: { srs } });
  return result.matchedCount === 1;
}

export async function insertReviewLog(log: ReviewLogDoc): Promise<void> {
  await (await reviewLogs()).insertOne({ ...log });
}

export async function countReviewsSince(
  userId: string,
  since: Date,
): Promise<{ reviews: number; introduced: number }> {
  const logs = await reviewLogs();
  const filter = { userId, reviewedAt: { $gte: since } };
  const [reviews, introduced] = await Promise.all([
    logs.countDocuments({ ...filter, wasNew: false }),
    logs.countDocuments({ ...filter, wasNew: true }),
  ]);
  return { reviews, introduced };
}
