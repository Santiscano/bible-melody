---
id: S-007
title: "Mine a verse into the deck"
type: feature
status: done
size: S
epic: Reader
depends_on: [S-005]
adrs: [ADR-0008]
needs: []
created_at: 2026-12-17
closed_at: 2026-12-28
approval: "Gates 1 and 2 delegated by the owner on 2026-12-17 (build the first working version autonomously; no push)"
---

# S-007 — Mine a verse into the deck

## User story
As a learner, I want to save a verse with one tap, so that I can review it later.

## Acceptance criteria
AC1 — Add
Given a verse not in my deck
When I press "Agregar al mazo"
Then a stage 1 card is created with a snapshot of text, Spanish and timings

AC2 — No duplicates
Given a verse already in my deck
When I add it again
Then there is still one card and the UI shows it as added

AC3 — Invalid verse
Given a verse that does not exist
Then nothing is created and a friendly message appears

## Out of scope
- Removing cards.

## Plan
Server Action → service → repository; unique index prevents duplicates.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1-AC3 | `tests/integration/learning.test.ts`, `tests/component/reader.test.tsx`, `tests/e2e/learn.spec.ts` | pass |

## Handoffs

## Review
### code-reviewer, loop 1 (2026-12-17): CHANGES_REQUESTED for the S-001..S-009 commit
- Fixed: adding two verses quickly saves both.
- Implemented by the orchestrator, not by the assigned agents.
### code-reviewer, loop 2 (2026-12-17): APPROVE
- Minor findings fixed afterwards by the orchestrator, each with a test: adding a verse already in the deck says so.
