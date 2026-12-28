---
id: S-017
title: "Progress: cards per stage, streak, minutes listened"
type: feature
status: in-review
size: M
epic: Scale & polish
depends_on: [S-009]
adrs: [ADR-0008]
needs: []
created_at: 2026-12-28
---

# S-017 — Progress: cards per stage, streak, minutes listened

## User story
As a learner, I want to see how my sentences move up the ladder and how much I listen, so that I keep a steady habit.

## Context
Reviews are already logged; listening time is not, so it is measured from now on. No scores, no tests: exposure and the ladder are what the method cares about.

## Acceptance criteria
AC1 — Cards per stage
Given a deck
Then the page shows the cards at stages 1, 2 and 3, and the mastered ones apart

AC2 — Streak
Given days with at least one review
Then the page shows how many in a row, ending today, or yesterday while today has none

AC3 — Minutes listened
Given audio or video plays in the Reader, a song, a review or the drill
Then that time is added to the day, and the page shows today, the total and the last 14 days

AC4 — No data
Given a new deck
Then every number is zero and nothing fails

AC5 — Bad input (negative)
Given no session or an impossible duration
Then nothing is stored

## Plan
Collection `listening_days` (one document per day, `$inc`). `useListeningTime` measures and sends at most every half minute. Days follow the server's clock, as the daily queue does. The streak counts reviews only: watching a video is never rewarded (S-013 licensing, condition 6). Bars have one series, one hue and every value as text (`dataviz`).

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1-AC5 | `tests/integration/progress.test.ts` | pass |
| AC2, AC3 | `tests/unit/progress.test.ts` | pass |
| AC1-AC3 | `tests/component/progress.test.tsx` | pass |
| AC5 | `tests/integration/auth-coverage.test.ts` | pass |

## Owner decisions (2026-12-28)
- The owner asked for every pending story to be finished in one run. Gate 1 and Gate 2 are recorded under that blanket approval; no individual review of this story or plan took place. Gate 3 (merge) stays with the owner.

## Review
### code-reviewer, 2026-12-28
Verdict: APPROVE with minors.
- Fixed: one measurement is capped at two minutes and one call at five, so a computer that slept adds no hours.
- Accepted: buffering at the start of a clip counts as listening (seconds at most).
- Left for the hosting ADR: days follow the clock of the server. On a UTC host an evening review in the Americas counts for the next day.
- Added e2e for the page (`practice.spec.ts`).
