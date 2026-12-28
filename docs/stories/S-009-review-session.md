---
id: S-009
title: "Review session"
type: feature
status: done
size: M
epic: Learn
depends_on: [S-007, S-008]
adrs: [ADR-0007]
needs: []
created_at: 2026-12-17
closed_at: 2026-12-28
approval: "Gates 1 and 2 delegated by the owner on 2026-12-17 (build the first working version autonomously; no push)"
---

# S-009 — Review session

## User story
As a learner, I want to review due verses audio-first, so that I understand them by ear.

## Acceptance criteria
AC1 — Stage 1
Given a stage 1 card
Then its audio plays and English and Spanish are visible

AC2 — Stage 2
Given a stage 2 card
Then only English is visible, and "Ver traducción" before revealing counts as a hint

AC3 — Stage 3
Given a stage 3 card
Then no text is visible until I press "Mostrar texto"

AC4 — Grade
When I grade a card
Then its schedule is saved, a review log is added and the next card appears

AC5 — End
Given no cards left
Then I see "¡Terminaste por hoy!"

AC6 — Double submit
Given the same card is graded twice from a stale screen
Then only the first grade is stored

## Out of scope
- Listening drill (S-010), statistics (S-017).

## Plan
Server page builds the queue; client session component; `gradeCard` action with an optimistic check on `srs.reps`.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1-AC6 | `tests/component/review.test.tsx`, `tests/integration/learning.test.ts`, `tests/e2e/learn.spec.ts` | pass |

## Handoffs

## Review
### code-reviewer, loop 1 (2026-12-17): CHANGES_REQUESTED for the S-001..S-009 commit
- Fixed (major): a double click or held key could grade a card not yet heard. Also: focus stays on the card, shortcuts for listen and reveal. Not covered by tests: the frame loop that stops the clip on time.
- Implemented by the orchestrator, not by the assigned agents.
### code-reviewer, loop 2 (2026-12-17): APPROVE
- Minor findings fixed afterwards by the orchestrator, each with a test: an ignored click or a held Space cannot grade; the closing message takes focus.
