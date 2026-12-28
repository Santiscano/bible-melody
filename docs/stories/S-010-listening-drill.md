---
id: S-010
title: "Listening drill: auto-advance, no grading"
type: feature
status: in-review
size: S
epic: Learn
depends_on: [S-009, S-013]
adrs: [ADR-0007]
needs: []
created_at: 2026-12-28
---

# S-010 — Listening drill: auto-advance, no grading

## User story
As a learner, I want my sentences to play one after another without grading, so that I get many exposures while I do something else.

## Context
docs/learning-method.md, "Daily session": auto-advance, no grading, just audio and the view of the current stage.

## Acceptance criteria
AC1 — Auto-advance
Given the learner has cards and presses "Empezar"
When a clip ends
Then after a 2 s pause (to repeat aloud) the next one plays, up to 50 cards, the most due first, once; nothing plays before the click

AC2 — Stage view
Given a card at stage 1, 2 or 3
Then it shows English and Spanish, English only, or no text

AC3 — No effect on the schedule
Given a drill is played
Then no review is logged and no card changes

AC4 — Control
Given a drill is running
Then it can be stopped, resumed and moved to the previous or next sentence, with buttons and the keyboard; it stops when a video card's tab is hidden or a clip cannot play

AC5 — Empty deck
Given there are no cards
Then the page says how to add some

## Plan
Page `/listen`, `ListeningDrill` on top of `ClipPlayer` (S-013), `getDrillCards` (read only). Menu entry "Escuchar sin calificar".

## Licensing
Covered by the S-013 verdict (conditions Y5' and 5): starts with a click, visible stop, no looping.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1, AC2, AC4, AC5 | `tests/component/listening-drill.test.tsx` | pass |
| AC1, AC3 | `tests/integration/lyric-cards.test.ts` (S-010) | pass |

## Owner decisions (2026-12-28)
- The owner asked for every pending story to be finished in one run. Gate 1 and Gate 2 are recorded under that blanket approval; no individual review of this story or plan took place. Gate 3 (merge) stays with the owner.

## Review
### code-reviewer (2026-12-28): CHANGES REQUESTED, fixed
- Fixed: the drill stops before a video when the tab is hidden; a verse goes on.
- Fixed: "Frase anterior" on the first sentence during the pause plays it again; a video that ends before its last line counts as the end of the clip; a player out of view stops the drill; going back after the end leaves the finished state.
- Not covered by a test: the limit of 50 cards.
- The fixes have tests seen failing first; they were not reviewed again.
