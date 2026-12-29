---
id: S-047
title: "Songs: move the lyrics as far as the song needs"
type: feature
status: in-review
size: S
epic: Songs
depends_on: [S-011, S-034, S-038]
adrs: [ADR-0006, ADR-0010]
needs: []
created_at: 2026-12-29
---

# S-047 — Songs: move the lyrics as far as the song needs

## User story
As a learner, I want to move the lyrics by any amount of time, so that songs whose video starts much later than the lyrics can also be in sync.

## Context
- Owner's request (verbatim, 2026-12-29): "veo tambien que el limite para ajustar la letra es 10 segundos, pero hay una cancion que particularmente inicia 20 segundos despues de lo que dice la letra, quiero poder ajustar esto, cambia lo que necesites para que no exista ese limite de +10 seg"
- That request is the owner's approval to build this (Gates 1 and 2). It replaces the ±10 s rule of S-011, S-034 (AC2) and S-038 (AC4).
- One press moves 0.25 s, so 20 s would be 80 presses. Two buttons that move 5 s are added.

## Acceptance criteria
AC1 — No limit in the player
Given a song whose offset is −10 s
When the learner keeps delaying the lyrics
Then the offset goes past −10 s, is saved, and stays after reloading
And the same is true past +10 s

AC2 — Big steps
Given the song page
When the learner presses "−5" or "+5"
Then the lyrics move 5 seconds at once, and the 0.25 s buttons still work for the fine adjustment

AC3 — No limit when adding a song
Given the add-song form or `POST /api/songs`
When the offset is a whole number of milliseconds beyond 10 s, such as −20000
Then it is accepted and kept

AC4 — Still a whole number (negative)
Given an offset that is text, has decimals or is too large to be an exact whole number
When it is sent
Then it is refused as before, the form says "Usa un número entero, como 1500 o -20000", and nothing is stored

## Out of scope
- Finding the offset automatically; a "this line starts now" button; different offsets inside one song.

## Plan
Remove the bounds from `SaveOffsetInput` and the add-song `OffsetMs` (both keep the whole-number check), remove the clamp in `SongPlayer`, add the 5 s buttons, and update the Spanish copy. Lyric cards read the offset at review time and have no limit. No stored data changes: the API only accepts more than before. No storage impact and no licensing impact.

## Test map
| AC | Tests |
|----|-------|
| AC1 | `tests/component/song-player.test.tsx`, `tests/integration/lyric-cards.test.ts`, `tests/e2e/songs.spec.ts` |
| AC2 | `tests/component/song-player.test.tsx`, `tests/e2e/songs.spec.ts` |
| AC3 | `tests/unit/songs-api-input.test.ts`, `songs-add-form.test.ts`, `tests/integration/songs-api.test.ts` |
| AC4 | the same unit files, `songs-api.test.ts`, `songs-browser.test.ts`, `add-song-form.test.tsx`, `tests/e2e/songs-add.spec.ts` |

## Handoffs
- 2026-12-29, orchestrator: tests first (10 failed for the old limit), then the change. Full Vitest: 1246 passed. Full Playwright: 69 passed, 1 skipped. Type check and ESLint: no errors. Checked at 320, 390 and 1280 px: no horizontal scroll. Afterwards the label was moved to its own row on screens up to 380 px, so the five controls stay together.
- Risk: item 3 (the songs API and the form now accept offsets they refused before; nothing accepted before is refused).

## Review
- 2026-12-29, `code-reviewer`: **APPROVE**, no blockers or majors. Fixed after the review: the e2e test waits for each save, the API privacy test sends an invalid offset again, new tests for a refused offset in the player's save, and the skill names the 5 s buttons.
- Follow-up (minor, already there at +10 s): with a large positive offset, a card whose line would fall before the start of the video plays from 0:00 with the wrong lyrics and does not stop by itself (`ClipPlayer`). Treat such a line as not in the video.
