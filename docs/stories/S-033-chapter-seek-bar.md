---
id: S-033
title: Seek bar for Bible chapters
type: feature
status: done
size: S
epic: Learn (SRS)
depends_on: [S-005]
adrs: []
needs: []
created_at: 2026-12-19
closed_at: 2026-12-28
---

# S-033 — Seek bar for Bible chapters

## User story
As a learner, I want a seek bar in the chapter Reader, like the one on YouTube, so that I can jump
to any point of the chapter audio without losing the sync between the English and Spanish text.

## Context
Requested directly by the owner on 2026-12-19, so the story was written after the code. Until now
the learner could only move verse by verse (S-005). Moving within the audio keeps the sentence in
context: every position still shows the verse narrated there with its faithful Spanish mirror.

## Acceptance criteria
AC1 — Jump to a point
Given a chapter is open
When the learner moves the seek bar to a time
Then the audio moves to that time and the verse narrated there is marked, English and Spanish together

AC2 — Follows playback
Given the audio is playing
When time passes
Then the bar and its clock (current time and total duration) follow the audio

AC3 — Not held back by an earlier verse jump
Given the learner chose a verse just before
When they move the bar elsewhere
Then the verse narrated at the new time is marked

AC4 — Repeat follows the bar
Given repeat is on
When the learner moves the bar into another verse
Then that verse is the one repeated

AC5 — Pause is kept
Given the audio is paused
When the learner moves the bar
Then the audio stays paused and the chosen verse is scrolled into view

AC6 — Keyboard
Given the bar was reached with Tab
When the learner presses the arrow keys
Then the audio moves five seconds forward or back; a bar focused with the mouse leaves the arrows
to the verse shortcuts

## Out of scope
- Seek bar for songs (YouTube has its own).
- Verse markers drawn on the bar.

## Open questions
- None.

## Plan
No new data, schema or dependency. `Reader` gets an uncontrolled `<input type="range">` (value in
ms, max from `audio.durationMs`, refined by the audio metadata). `seekTo` moves the audio, clears
the pending verse jump, moves repeat and marks the verse with `currentVerseIndex`. The bar value is
written through a ref and the clock renders once per second, so playback does not re-render the
chapter on every frame. `formatClock` in `src/lib/sync.ts` formats the time.

## Licensing
Not needed: no content source changed.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1 | reader.test.tsx › chapter seek bar › moves the audio to the chosen point… / keeps English and Spanish… | pass |
| AC2 | reader.test.tsx › chapter seek bar › follows playback and tells the time; sync.test.ts › formatClock | pass |
| AC3 | reader.test.tsx › chapter seek bar › is not held back by a verse chosen just before | pass |
| AC4 | reader.test.tsx › chapter seek bar › moves the repetition to the verse chosen on the bar | pass |
| AC5 | reader.test.tsx › chapter seek bar › does not start playback while paused | pass |
| AC6 | reader.test.tsx › chapter seek bar keyboard › moves five seconds with the arrows… | pass |

## Handoffs
### orchestrator — 2026-12-19
- Changed: `src/components/player/Reader.tsx`, `src/lib/sync.ts`, `src/i18n/es.ts`, tests.
- How to verify: open a chapter, drag the bar while playing and while paused; check the marked verse.
- Open issues: `pnpm e2e` and a manual browser check not run yet. The local `node_modules` is
  incomplete (`zod`, `@babel/core` missing): 4 test files, `tsc` (76 errors) and ESLint fail the
  same way on `main`; run `pnpm install`.

## Review
(code-reviewer)

## QA
(qa-engineer)
