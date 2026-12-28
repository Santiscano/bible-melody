---
id: S-005
title: "Reader: synchronized playback of John 1"
type: feature
status: done
size: M
epic: Reader
depends_on: [S-003, S-004]
adrs: []
needs: []
created_at: 2026-12-17
closed_at: 2026-12-28
approval: "Gates 1 and 2 delegated by the owner on 2026-12-17 (build the first working version autonomously; no push)"
---

# S-005 — Reader: synchronized playback of John 1

## User story
As a learner, I want to hear John 1 while the current verse is highlighted, so that I connect sound and text.

## Acceptance criteria
AC1 — Highlight
Given playing audio
When the time enters a verse
Then that verse is marked as current

AC2 — Navigation
When I press previous or next, or tap a verse
Then playback moves to the start of that verse

AC3 — Repeat
Given repeat is on
When the verse ends
Then it plays again until I turn repeat off

AC4 — Speed
When I choose 0.75, 0.9 or 1
Then the audio plays at that speed

AC5 — Attribution
Then the page shows the text, audio and AI translation attributions

## Out of scope
- Word-level highlighting.

## Plan
Server page loads the chapter; one client Reader component; pure time logic in `src/lib/sync.ts`.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1-AC5 | `tests/component/reader.test.tsx`, `tests/unit/sync.test.ts`, `tests/e2e/learn.spec.ts` | pass |

## Handoffs

## Review
### code-reviewer, loop 1 (2026-12-17): CHANGES_REQUESTED for the S-001..S-009 commit
- Fixed: a broken audio file is explained after a full load; Space plays or pauses after using the mouse. Not covered by tests: auto-scroll and the lead-in guard.
- Implemented by the orchestrator, not by the assigned agents.
### code-reviewer, loop 2 (2026-12-17): APPROVE
- Minor findings fixed afterwards by the orchestrator, each with a test: letter shortcuts keep keyboard focus.
