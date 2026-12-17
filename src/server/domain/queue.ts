import "server-only";

type Queueable = {
  createdAt: Date;
  srs: { stage: number; dueAt: Date; fsrs: { reps: number } };
};

/** Due reviews (stage 3 to 1, then oldest due), then new cards in mining order, within today's limits. */
export function buildQueue<T extends Queueable>(
  due: readonly T[],
  limits: { newPerDay: number; maxReviewsPerDay: number },
  today: { reviews: number; introduced: number },
): T[] {
  const isNew = (c: T) => c.srs.fsrs.reps === 0;
  const reviews = due
    .filter((c) => !isNew(c))
    .sort((a, b) => b.srs.stage - a.srs.stage || +a.srs.dueAt - +b.srs.dueAt)
    .slice(0, Math.max(0, limits.maxReviewsPerDay - today.reviews));
  const fresh = due
    .filter(isNew)
    .sort((a, b) => +a.createdAt - +b.createdAt)
    .slice(0, Math.max(0, limits.newPerDay - today.introduced));
  return [...reviews, ...fresh];
}

export function startOfDay(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}
