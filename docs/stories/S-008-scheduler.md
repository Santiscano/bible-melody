---
id: S-008
title: "Scheduler: FSRS and the 3-stage ladder"
type: feature
status: done
size: M
epic: Learn
depends_on: [S-001]
adrs: [ADR-0007]
needs: []
created_at: 2026-12-17
closed_at: 2026-12-28
approval: "Gates 1 and 2 delegated by the owner on 2026-12-17 (build the first working version autonomously; no push)"
---

# S-008 — Scheduler: FSRS and the 3-stage ladder

## User story
As a learner, I want support to fade as I remember, so that I end up understanding by ear.

## Acceptance criteria
AC1 — Ladder table
Given the seven cases in the `srs-stage-ladder` skill
Then each produces the expected stage and mastered flag

AC2 — Hint
Given a hint was used
Then the rating is capped at Hard

AC3 — Queue
Given due and new cards
Then due cards come first ordered by stage 3→1 and due date, then new cards by mining time, within the daily limits

AC4 — Purity
Then the domain never reads the clock; `now` is a parameter

## Out of scope
- Tuning thresholds from data.

## Plan
`src/server/domain/`; thresholds come from `app_config` with defaults.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1, AC2, AC4 | `tests/unit/scheduler.test.ts` | pass |
| AC3 | `tests/unit/queue.test.ts` | pass |

## Handoffs

## Review
### code-reviewer, loop 1 (2026-12-17): CHANGES_REQUESTED for the S-001..S-009 commit
- Stale grades are now tested.
- Implemented by the orchestrator, not by the assigned agents.
### code-reviewer, loop 2 (2026-12-17): APPROVE
