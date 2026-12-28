---
id: S-013
title: "Mine lyric lines into the deck"
type: feature
status: in-review
size: M
epic: Songs
depends_on: [S-009, S-011]
adrs: [ADR-0006, ADR-0007, ADR-0015]
needs: []
created_at: 2026-12-28
---

# S-013 — Mine lyric lines into the deck

## User story
As a learner, I want to add lines of a song to my deck, so that I repeat them with the same fading ladder as verses until I understand them by ear.

## Context
Rules in docs/learning-method.md ("Songs specifics"): lines under 4 words join the next one; a repeated chorus line is one card.

## Acceptance criteria
AC1 — Add a line
Given a published song
When the learner presses "Agregar al mazo" on a line
Then a stage 1 card is created with the English, the Spanish, the segment times, the video credit and the lyrics provenance, and the line shows "En tu mazo"

AC2 — Short lines
Given a line with fewer than 4 words
Then its card joins the following lines until it has 4, unless more than 3 s of silence separate them; the wording is never changed

AC3 — Chorus
Given lines with the same words
Then they share one card with the first appearance's times, and all of them show as added

AC4 — Same schedule
Given verse and lyric cards are due
Then they are reviewed in one session with the same rules; the clip uses the song's current offset

AC5 — Corrections
Given a song is published again
Then its cards get the corrected text and times and keep their schedule

AC6 — Bad input (negative)
Given an unknown song or line, or no session
Then nothing is stored and an error code is answered

AC7 — Playback
Given a lyric card
Then YouTube's player plays only the segment, visible and uncovered at every stage, with its credits; stage 3 hides only our text; it pauses when the tab is hidden or the player leaves the view

## Out of scope
Sub-line segments; mining from the keyboard on the song page.

## Known limit
At stage 3 a lyric video may show the words itself. YouTube does not allow covering it.

## Plan
`src/lib/lyric-units.ts` (pure: join and dedup). Card `kind: "lyric"`, `sourceRef` as in ADR-0015 (no index or data migration). `ClipPlayer` plays either source for the review session. `publishSong` refreshes snapshots. Storage: about 1 KB per card.

## Licensing
(licensing-guardian, 2026-12-28) **OK-personal-only** for the lyric and Spanish snapshots; playback OK. Public release: BLOCKED for lyrics without permission; YouTube needs a new terms review.
1. Snapshots stay in private MongoDB with provenance; never in git, logs, screenshots or exports.
2. Joining and deduplicating must not alter wording. Cards stay behind login.
3. Player at least 200x200, uncovered at every stage.
4. **Y5' (replaces S-011 Y5 for review and drill).** The owner starts the session with a click; autoplay only with more than half the player visible, one player at a time; a play button remains. The song page keeps Y5.
5. The drill advances only within that session, with a visible stop; pause when hidden or out of view; no unattended looping.
6. No download, extraction or replacement audio; ads and controls untouched; no rewards for watching.
7. Credits at every stage; the translation note where Spanish shows.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1-AC6 | `tests/integration/lyric-cards.test.ts`, `auth-coverage.test.ts` | pass |
| AC1, AC3 | `tests/component/song-player.test.tsx` | pass |
| AC2, AC3 | `tests/unit/lyric-units.test.ts` | pass |
| AC7 | `tests/component/clip-player.test.tsx` | pass |

## Owner decisions (2026-12-28)
- The owner asked for every pending story to be finished in one run. Gate 1 and Gate 2 are recorded under that blanket approval; no individual review of this story or plan took place. Gate 3 (merge) stays with the owner.

## Review
### code-reviewer (2026-12-28): CHANGES REQUESTED, fixed
- Fixed: replay stopped at once while YouTube still answered the old position (the end counts only after the seek arrives).
- Fixed: a video could start in a hidden tab. `ClipPlayer` refuses and tells its parent (`onStopped`).
- Fixed: publishing again could put another sentence in a card. Cards now follow their sentence (`followUnit`, ADR-0015 updated); a sentence that is gone keeps its snapshot. The query starts with `userId`.
- Fixed: the review session no longer starts a video before the first click (Y5'): if the first card is a lyric, the learner presses "Escuchar".
- Open: the owner has not accepted ADR-0015 yet.
- The fixes have tests seen failing first; they were not reviewed again.

### Gentle AI native review (2026-12-28): approved
Risk, resilience and reliability, over the fixes made after the first review (`5f8bb7a..f6bda14`). Nothing blocking. Fixed afterwards: a retry of a correction already stored was refused; the wait for a seek was counted in frames; a card added while others move no longer stops the rest; the recognizer fills every silent stretch, also before the first word. These last fixes were not reviewed.
Left as they are: two sentences that swap places keep their old cards (ADR-0015); the test of a save during publishing does not force the order; `practice.spec.ts` needs the specs before it.
