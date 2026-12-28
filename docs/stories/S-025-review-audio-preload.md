---
id: S-025
title: "Review session: do not pull a whole chapter mp3 per card"
type: chore
status: in-review
size: S
epic: Scale & polish
depends_on: [S-009, S-024]
adrs: [ADR-0009]
needs: []
created_at: 2026-12-28
---

# S-025 — Review session: do not pull a whole chapter mp3 per card

## User story
As the owner, I want a review card to load only what it plays, so that openbible.com is not asked for whole chapters.

## Context
S-024 licensing condition C2: with the remote fallback, `preload="auto"` lets the browser fetch a full chapter for one verse.

## Acceptance criteria
AC1 — No eager download
Given a review card is on screen
Then its audio element preloads metadata only; the clip is requested (byte ranges) when it plays

AC2 — Same chapter, same element
Given the next card belongs to the same chapter
Then the same audio element is reused and seeks to the new clip

## Plan
`preload="metadata"`, as the Reader already does. The browser still buffers some seconds ahead while a clip plays; that cannot be controlled from the page.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1, AC2 | `tests/component/review.test.tsx` (S-025) | pass |

## Owner decisions (2026-12-28)
- The owner asked for every pending story to be finished in one run. Gate 1 and Gate 2 are recorded under that blanket approval; no individual review of this story or plan took place. Gate 3 (merge) stays with the owner.

## Review
### code-reviewer (2026-12-28): APPROVE, no findings
