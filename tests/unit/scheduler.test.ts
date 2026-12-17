import { describe, expect, it } from "vitest";
import { newSrs, nextStage, previewMinutes, reviewCard } from "@/server/domain/scheduler";
import { LearningConfig, type Rating, type Stage } from "@/schemas/learning";

const cfg = LearningConfig.parse({});
const now = new Date("2026-01-10T12:00:00Z");

describe("S-008 AC1 ladder table", () => {
  it.each<[number, Stage, Rating[], Rating, number, number, Stage, boolean]>([
    // case, stage, last ratings, effective rating, consecutiveAgain before, stability', stage', mastered
    [1, 1, [3], 3, 0, 8, 2, false],
    [2, 1, [3], 3, 0, 5, 1, false],
    [3, 1, [2], 3, 0, 9, 1, false],
    [4, 2, [3], 2, 0, 25, 2, false],
    [5, 2, [1], 1, 1, 30, 1, false],
    [6, 1, [1], 1, 1, 30, 1, false],
    [7, 3, [3], 3, 0, 61, 3, true],
    [8, 2, [3], 3, 0, 21, 3, false],
    [9, 3, [1], 1, 1, 70, 2, false],
  ])("case %i", (_n, stage, last, rating, again, stability, expected, mastered) => {
    const r = nextStage(
      { stage, lastRatings: last, consecutiveAgain: again },
      rating,
      stability,
      cfg,
    );
    expect(r.stage).toBe(expected);
    expect(r.mastered).toBe(mastered);
  });

  it("resets the Again counter after a demotion and keeps only three ratings", () => {
    const r = nextStage({ stage: 3, lastRatings: [3, 3, 1], consecutiveAgain: 1 }, 1, 10, cfg);
    expect(r).toMatchObject({ stage: 2, consecutiveAgain: 0, lastRatings: [3, 1, 1] });
  });
});

describe("S-008 reviewCard", () => {
  it("AC2 caps the rating at Hard when a hint was used", () => {
    const { log, srs } = reviewCard(newSrs(now), 4, true, now, cfg);
    expect(log.rating).toBe(2);
    expect(srs).toEqual(reviewCard(newSrs(now), 2, false, now, cfg).srs);
  });

  it("AC2 leaves Again as Again when a hint was used", () => {
    expect(reviewCard(newSrs(now), 1, true, now, cfg).log.rating).toBe(1);
  });

  it("schedules in the future and reports the stage reviewed", () => {
    const { srs, log } = reviewCard(newSrs(now), 3, false, now, cfg);
    expect(srs.dueAt.getTime()).toBeGreaterThan(now.getTime());
    expect(srs.fsrs.reps).toBe(1);
    expect(log).toMatchObject({ stageAtReview: 1, wasNew: true, rating: 3 });
  });

  it("promotes 1 to 2 to 3 after successful reviews on their due dates", () => {
    let srs = newSrs(now);
    let t = now;
    const stages: number[] = [];
    for (let i = 0; i < 5; i++) {
      srs = reviewCard(srs, 3, false, t, cfg).srs;
      t = srs.dueAt;
      stages.push(srs.stage);
    }
    expect(stages).toEqual([1, 1, 2, 3, 3]);
    expect(srs.mastered).toBe(true);
  });

  it("AC4 gives the same result for the same inputs", () => {
    expect(reviewCard(newSrs(now), 3, false, now, cfg)).toEqual(
      reviewCard(newSrs(now), 3, false, now, cfg),
    );
  });

  it("previews increasing intervals per rating", () => {
    const p = previewMinutes(newSrs(now), now, cfg);
    expect(p[1]).toBeLessThanOrEqual(p[2]);
    expect(p[2]).toBeLessThanOrEqual(p[3]);
    expect(p[3]).toBeLessThan(p[4]);
  });
});
