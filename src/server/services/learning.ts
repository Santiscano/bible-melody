import "server-only";
import {
  GradeCardInput,
  MineLyricInput,
  MineVerseInput,
  type DrillCard,
  type GradeResult,
  type LearningConfig,
  type MineResult,
  type ReviewCard,
} from "@/schemas/learning";
import { buildQueue, startOfDay } from "../domain/queue";
import { newSrs, previewMinutes, reviewCard } from "../domain/scheduler";
import { lyricUnits, unitOfLine } from "@/lib/lyric-units";
import { lyricSnapshot, lyricSourceRef, verseSnapshot } from "../domain/snapshot";
import {
  countReviewsSince,
  findActiveCards,
  findCard,
  findDueCards,
  findNextDueAt,
  insertCardOnce,
  insertReviewLog,
  updateSrs,
  type StoredCard,
} from "../repositories/cards";
import { findChapter } from "../repositories/chapters";
import { getLearningConfig } from "../repositories/config";
import { findFullSong, findSongOffsets } from "../repositories/songs";
import { OWNER_ID } from "./user";

/** A card due again within this time comes back in the same session. */
const SAME_SESSION_MS = 20 * 60_000;

export async function mineVerse(input: unknown, now: Date): Promise<MineResult> {
  const parsed = MineVerseInput.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid_input" };
  const { chapterId, verseRef } = parsed.data;
  const chapter = await findChapter(chapterId);
  const index = chapter?.verses.findIndex((v) => v.ref === verseRef) ?? -1;
  if (!chapter || index < 0) return { ok: false, code: "verse_not_found" };

  const created = await insertCardOnce({
    userId: OWNER_ID,
    kind: "verse",
    sourceRef: { chapterId, verseRef },
    snapshot: verseSnapshot(chapter, index),
    srs: newSrs(now),
    createdAt: now,
    suspended: false,
  });
  return { ok: true, created };
}

/** Adds the line to the deck, joined and deduplicated as `lyricUnits` says (S-013). */
export async function mineLyric(input: unknown, now: Date): Promise<MineResult> {
  const parsed = MineLyricInput.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid_input" };
  const song = await findFullSong(parsed.data.songId);
  const unit = song && unitOfLine(lyricUnits(song.lines), parsed.data.lineIdx);
  if (!song || !unit) return { ok: false, code: "line_not_found" };

  const created = await insertCardOnce({
    userId: OWNER_ID,
    kind: "lyric",
    sourceRef: lyricSourceRef(song._id, unit.key),
    snapshot: lyricSnapshot(song, unit),
    srs: newSrs(now),
    createdAt: now,
    suspended: false,
  });
  return { ok: true, created };
}

export async function getReviewSession(now: Date): Promise<{
  cards: ReviewCard[];
  hasCards: boolean;
  nextReviewMinutes: number | null;
}> {
  const [cfg, due, today, nextDueAt] = await Promise.all([
    getLearningConfig(),
    findDueCards(OWNER_ID, now),
    countReviewsSince(OWNER_ID, startOfDay(now)),
    findNextDueAt(OWNER_ID),
  ]);
  const queue = buildQueue(due, cfg, today);
  const offsets = await offsetsOf(queue);
  return {
    cards: queue.map((c) => toReviewCard(c, now, cfg, offsets)),
    hasCards: nextDueAt !== null,
    nextReviewMinutes: minutesUntil(nextDueAt, now),
  };
}

const DRILL_SIZE = 50;

/** Cards for listening without grading, the most due first. Reads only: no schedule changes. */
export async function getDrillCards(): Promise<DrillCard[]> {
  const found = await findActiveCards(OWNER_ID, DRILL_SIZE);
  const offsets = await offsetsOf(found);
  return found.map((card) => ({
    id: card._id.toHexString(),
    stage: card.srs.stage,
    ...playable(card, offsets),
  }));
}

export async function gradeCard(input: unknown, now: Date): Promise<GradeResult> {
  const parsed = GradeCardInput.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid_input" };
  const { cardId, expectedReps, rating, hintUsed, elapsedMs } = parsed.data;

  const card = await findCard(OWNER_ID, cardId);
  if (!card || card.srs.fsrs.reps !== expectedReps) return { ok: false, code: "stale_card" };
  const cfg = await getLearningConfig();
  const { srs, log } = reviewCard(card.srs, rating, hintUsed, now, cfg);
  if (!(await updateSrs(card, srs))) return { ok: false, code: "stale_card" };
  await insertReviewLog({ ...log, cardId, userId: OWNER_ID, reviewedAt: now, elapsedMs });

  const soon = srs.dueAt.getTime() - now.getTime() <= SAME_SESSION_MS;
  return {
    ok: true,
    repeat: soon ? toReviewCard({ ...card, srs }, srs.dueAt, cfg, await offsetsOf([card])) : null,
    nextReviewMinutes: minutesUntil(await findNextDueAt(OWNER_ID), now),
  };
}

function minutesUntil(date: Date | null, now: Date): number | null {
  return date && date > now ? Math.ceil((date.getTime() - now.getTime()) / 60_000) : null;
}

const offsetsOf = (cards: StoredCard[]) =>
  findSongOffsets([...new Set(cards.flatMap((c) => c.snapshot.video?.videoId ?? []))]);

const playable = ({ snapshot }: StoredCard, offsets: Map<string, number>) => ({
  snapshot,
  ...(snapshot.video && { offsetMs: offsets.get(snapshot.video.videoId) ?? 0 }),
});

function toReviewCard(
  card: StoredCard,
  now: Date,
  cfg: LearningConfig,
  offsets: Map<string, number>,
): ReviewCard {
  return {
    id: card._id.toHexString(),
    verseRef: card.sourceRef.verseRef,
    reps: card.srs.fsrs.reps,
    stage: card.srs.stage,
    ...playable(card, offsets),
    preview: previewMinutes(card.srs, now, cfg),
  };
}
