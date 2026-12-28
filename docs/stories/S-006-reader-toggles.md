---
id: S-006
title: "Reader: Spanish and English toggles, phrase pairs"
type: feature
status: done
size: S
epic: Reader
depends_on: [S-005]
adrs: []
needs: []
created_at: 2026-12-17
closed_at: 2026-12-28
approval: "Gates 1 and 2 delegated by the owner on 2026-12-17 (build the first working version autonomously; no push)"
---

# S-006 — Reader: Spanish and English toggles, phrase pairs

## User story
As a learner, I want to hide Spanish or English, so that I rely on my ears step by step.

## Acceptance criteria
AC1 — Spanish toggle
When I turn Spanish off
Then no Spanish is shown, and turning it on restores it

AC2 — English toggle
When I turn English off
Then the English text is hidden and the audio keeps playing

AC3 — Phrase pairs
When I tap or focus an English phrase
Then its Spanish phrase is highlighted

## Out of scope
- Explaining grammar.

## Plan
State in the Reader component.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1-AC3 | `tests/component/reader.test.tsx` | pass |

## Handoffs

## Review
### code-reviewer, loop 1 (2026-12-17): CHANGES_REQUESTED for the S-001..S-009 commit
- No open findings for this story.
- Implemented by the orchestrator, not by the assigned agents.
### code-reviewer, loop 2 (2026-12-17): APPROVE
