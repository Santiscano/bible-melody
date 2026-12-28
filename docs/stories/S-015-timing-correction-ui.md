---
id: S-015
title: "Timing correction page"
type: feature
status: in-review
size: M
epic: Scale & polish
depends_on: [S-018]
adrs: [ADR-0005, ADR-0016]
needs: []
created_at: 2026-12-28
---

# S-015 — Timing correction page

## User story
As the owner, I want to nudge where a verse starts and ends, so that each clip plays exactly its sentence.

## Acceptance criteria
AC1 — Hear the draft
Given the admin is on the correction page of a chapter
When they move the start or end in steps of 0.1 s and press "Escuchar"
Then exactly that draft plays, without the padding the Reader adds

AC2 — Save
Given a valid draft
When it is saved
Then the chapter and the cards mined from it get the new times, marked `manual`, and the cards keep their schedule

AC3 — Neighbours
Given a neighbour touches the verse, or the draft overlaps it
Then their shared boundary moves too

AC4 — Refused (negative)
Given a verse would last under 0.3 s or leave the recording, or the verse does not exist, or the user is not an admin
Then nothing is stored and the page says why

AC5 — Corrections survive
Given the chapter is published again with the same recording and verses
Then its corrected times stay

## Plan
Pages `/read/[version]/[chapter]/edit` (404 for non-admins; linked from the Reader for admins). Pure rules in `src/server/domain/corrections.ts`. `replaceVerses` writes only if the verses are still the ones read, and the service tries again otherwise. No storage growth, no new content source.

## Out of scope
Lyric line times: a song has one offset for the whole video.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1, AC2, AC4 | `tests/component/correction-editor.test.tsx` | pass |
| AC2-AC5 | `tests/unit/corrections.test.ts`, `tests/integration/corrections.test.ts` | pass |
| AC4 | `tests/integration/auth-coverage.test.ts` | pass |

## Owner decisions (2026-12-28)
- The owner asked for every pending story to be finished in one run. Gate 1 and Gate 2 are recorded under that blanket approval; no individual review of this story or plan took place. Gate 3 (merge) stays with the owner.

## Review
### code-reviewer, 2026-12-28
Verdict: APPROVE with minors. Fixed the same day:
- Publishing now writes only over the verses it read, and merges again otherwise, so a correction saved meanwhile is kept.
- Cards are refreshed from the chapter as stored at that moment, not from the copy of an older save.
- The page sends the times it showed; an older page gets "stale" instead of undoing the other edge.

Added e2e (`practice.spec.ts`): an admin corrects a verse, a basic user gets no link and the "not found" page. The fixes were not reviewed again.
