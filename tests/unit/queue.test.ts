import { describe, expect, it } from "vitest";
import { buildQueue, startOfDay } from "@/server/domain/queue";

const d = (s: string) => new Date(s);
const card = (id: string, stage: number, dueAt: string, reps = 1, createdAt = "2026-01-01") => ({
  id,
  createdAt: d(createdAt),
  srs: { stage, dueAt: d(dueAt), fsrs: { reps } },
});
const limits = { newPerDay: 10, maxReviewsPerDay: 100 };
const none = { reviews: 0, introduced: 0 };
const ids = (q: { id: string }[]) => q.map((c) => c.id);

describe("S-008 AC3 queue", () => {
  const cards = [
    card("new-b", 1, "2026-01-01", 0, "2026-01-03"),
    card("s1", 1, "2026-01-01"),
    card("s3-late", 3, "2026-01-05"),
    card("new-a", 1, "2026-01-01", 0, "2026-01-02"),
    card("s3-early", 3, "2026-01-02"),
    card("s2", 2, "2026-01-01"),
  ];
  it("orders due cards by stage 3 to 1 then due date, then new cards by mining time", () => {
    expect(ids(buildQueue(cards, limits, none))).toEqual([
      "s3-early",
      "s3-late",
      "s2",
      "s1",
      "new-a",
      "new-b",
    ]);
  });
  it("subtracts what was already done today from the limits", () => {
    const q = buildQueue(
      cards,
      { newPerDay: 2, maxReviewsPerDay: 3 },
      { reviews: 1, introduced: 1 },
    );
    expect(ids(q)).toEqual(["s3-early", "s3-late", "new-a"]);
  });
  it("returns nothing when limits are already exceeded", () => {
    expect(
      buildQueue(cards, { newPerDay: 1, maxReviewsPerDay: 1 }, { reviews: 5, introduced: 5 }),
    ).toEqual([]);
  });
});

describe("startOfDay", () => {
  it("is local midnight", () => {
    const s = startOfDay(new Date(2026, 0, 10, 15, 30));
    expect(s).toEqual(new Date(2026, 0, 10, 0, 0, 0, 0));
  });
});
