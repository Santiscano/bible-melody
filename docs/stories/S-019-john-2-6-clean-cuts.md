---
id: S-019
title: "John 2 to 6, and repeats that never touch the next verse"
type: feature
status: in-review
size: M
epic: Foundations
depends_on: [S-003, S-004, S-005]
adrs: [ADR-0003, ADR-0005]
needs: []
created_at: 2026-12-17
approval: "Requested by the owner on 2026-12-17: fix the repeat of one verse, then continue with the next five chapters of John"
---

# S-019 — John 2 to 6, and repeats that never touch the next verse

## User story
As a learner, I want each verse to repeat cleanly and more chapters to listen to, so that I can keep practising by ear.

## Acceptance criteria
AC1 — Clean cuts
Given a verse is repeating, or plays in a review
When it ends
Then nothing of the next verse is heard, and its own last word is complete

AC2 — Saved cards
Given a verse already in the deck
When its chapter is published again with corrections
Then the card uses the corrected timings and translation, and keeps its progress

AC3 — Verses the version omits
Given a verse the BSB leaves empty on purpose (John 5:4)
Then it is skipped without renumbering, the Reader says so, and any other empty verse stops the ingestion

AC4 — Content
Given John 2 to 6
Then each chapter passes `pnpm content check` and can be opened from the home page

## Out of scope
- Human review of translations (S-016), correcting timings by hand (S-015), the rest of John (S-014).

## Plan
- Cause: recognized word times were 90 to 390 ms late, so a clip ending "just before" the next verse included its first sound.
- Verse limits now come from the real silences in the recording (`snapToSilence`); the clip also stops 80 ms before the next verse.
- Same sources, licence and narrator as John 1: no new licensing verdict needed.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1 | `tests/unit/content.test.ts`, `tests/unit/sync.test.ts`; output recorded in Chromium while repeating 5 verses | pass |
| AC2 | `tests/integration/learning.test.ts` | pass |
| AC3 | `tests/unit/content.test.ts`; real run of `pnpm content ingest-text JHN.5` | pass |
| AC4 | `pnpm content check` for John 1 to 6; each page opened | pass |

## Handoffs
### orchestrator — 2026-12-17
- John 1 was aligned and published again with the corrected limits. Storage: about 205 KB for the six chapters.
- The narrator does not pause between 1:24 and 1:25, nor between 2:9 and 2:10: those repeats are cut at the quietest moment.
- John 6:48 triggers the pace warning; checked, it is a short verse read quickly.
- The 232 new translations are AI output with `reviewed: false`.
- Follow-up for S-014: the home page sorts chapters as text, so John 10 would come before John 2.

## Review
### code-reviewer (2026-12-17): APPROVE
- Minor findings and nits fixed afterwards by the orchestrator, with tests: corrected translations reach saved cards; five Spanish corrections (3:10, 5:33, 6:2, 6:6, 6:14); limits never pass the end of the recording; a note for omitted verses.
- The reviewer read the Spanish of the 232 new verses against the English. This does not replace the human review.
- Deferred to S-018: an index on `sourceRef.chapterId` for the card update (harmless with one user).
