---
id: S-027
title: "Romans 1 to 6"
type: feature
status: done
size: M
epic: Foundations
depends_on: [S-023]
adrs: [ADR-0003, ADR-0004, ADR-0005]
needs: []
created_at: 2026-12-17
closed_at: 2026-12-28
approval: "Requested by the owner on 2026-12-17: work on the first six chapters of Romans, on its own branch for the owner to merge"
---

# S-027 — Romans 1 to 6

## User story
As a learner, I want the first six chapters of Romans, so that I can listen to and mine a letter after the Gospel of John.

## Acceptance criteria
AC1 — Content
Given Romans 1 to 6
Then each chapter passes `pnpm content check`, is published, can be opened from the sidebar under "Romanos", and its verses repeat without sound from the next one

AC2 — Faithful Spanish
Given each verse of Romans 1 to 6
Then its Spanish translates the exact BSB English shown, with phrase pairs, and follows `scripts/content/glossary.json`

AC3 — Recognizer retries impossible output (found during this story)
Given a part of a recording for which Whisper returns word times outside that part
Then the part is heard again as two halves cut at its quietest moment, and the halves are kept only if their times fit

## Plan
Same sources, licence, narrator and pipeline as S-021, run with `pnpm content book ROM 1-6` (S-023).
No paid API: the translations are written in the Claude Code session (owner decision, 2026-12-17) and saved as the gitignored `translation.json` of each chapter.
`catalog.ts` already knows ROM ("Romanos") and the sidebar groups books in Bible order, so the app needs no change.
New glossary entries: Paul → Pablo, Rome → Roma, Gentiles → gentiles, gospel → evangelio, righteousness → justicia, Adam → Adán.
Pipeline fix (AC3): `scripts/content/lib/recognize-parts.ts`, a pure loop with the recognizer injected, used by `recognize.ts`.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1 | `pnpm content book ROM 1-6`: all six chapters checked and published; loudness at every clip edge measured in the recordings | pass |
| AC2 | `validateTranslation` (reconstruction, length ratio, glossary, forbidden) on all 161 verses | pass |
| AC3 | `tests/unit/recognize-parts.test.ts`; ROM.2 aligned again with the fix | pass |

## Handoffs
### orchestrator — 2026-12-17
- 161 verses (32, 29, 31, 25, 21, 23), published to Atlas. Storage: about 125 KB in MongoDB for the six chapters.
- ROM.2 first came out wrong: for its first part (0–16 s) Whisper returned only "Audio Bible Romans chapter 2" at 28 s and left verse 1 out, so 2:1 had confidence 0 and 2:2 ended before it started; the book command refused to publish it. The same audio with a tiny difference is heard correctly, so a plain rerun does not help. With the AC3 retry, ROM.2 has no low confidence and 2:1 starts at 4.86 s.
- The narrator does not pause between 1:9 and 1:10, 2:15 and 2:16, 5:13 and 5:14: those repeats end abruptly, at the right word (as accepted in S-019 and S-020). Every other clip edge is under −31 dB, and the louder ends (2:11, 3:15, 6:17) are the verse's own last word followed by silence.
- Recognizer differences: American/British spellings (1:25 "worshiped", 1:26 "dishonorable"), "O" heard as "oh" (2:3), and in 2:15 the narrator seems to read "conscience" where the BSB text has "consciences". Worth a listen.
- The 161 translations are AI output written in the session (no paid API), with `reviewed: false`.
- Not run: `pnpm e2e` (no UI change).

## Review
### code-reviewer (2026-12-17): CHANGES_REQUESTED
- Read all 161 translations: no omissions, no vosotros, key terms consistent across the six chapters.
- Fixed (major): 3:25 "atoning sacrifice" was "sacrificio para perdón de pecados" (added explanation); it is now "sacrificio de expiación".
- Fixed (translations): 1:12, 1:14 (necios), 1:16 (a todo el que cree / al judío), 1:18 (suprimen), 2:12 (perecerán), 3:4, 3:7 (veracidad), 3:16 (a su paso), 4:6 (dicha), 4:25, 6:4, 6:9 (fue resucitado), 5:14 (transgredió), 5:15 and 5:19 (los muchos).
- Fixed (code): each half is checked against its own range, so a first-half word placed after the cut is rejected; no retry for parts under 200 ms; one console line per retry; `RATE` and `FRAME` defined once. Two new tests (a later part is shifted; a first-half word past the cut is rejected).
- All 161 verses validated again and the six chapters published again. The corrections were not reviewed again.
