---
id: S-016
title: "Translation review page"
type: feature
status: in-review
size: M
epic: Scale & polish
depends_on: [S-018, S-015]
adrs: [ADR-0004, ADR-0016]
needs: []
created_at: 2026-12-28
---

# S-016 — Translation review page

## User story
As the owner, I want to review and fix the Spanish of verses and lyric lines, so that I can trust that it says what the English says.

## Acceptance criteria
AC1 — What is pending
Given a chapter or a song
Then the admin sees each phrase in English with its Spanish, how many items are reviewed, and can show only the pending ones

AC2 — Approve
Given the Spanish is right
When "Está bien" is pressed
Then it is marked as reviewed and nothing else changes

AC3 — Correct
Given new Spanish for a phrase
When it is saved
Then the text is rebuilt from its phrases, marked `manual` and reviewed, and the cards get it; in a song, every line with the same English changes

AC4 — Rules (negative)
Given Spanish that breaks a rule of the `faithful-translation` skill, or English that changed meanwhile, or a user who is not an admin
Then nothing is stored and the page says why

AC5 — Corrections survive
Given the content is published again with the same English
Then reviewed Spanish stays

## Plan
Same page component as S-015, plus `/songs/[id]/edit`. The English is never editable (golden rules 4 and 5). Corrected text is stored with the song in the private database only, and is never logged.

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
Verdict: CHANGES REQUESTED, one major, fixed the same day:
- Major: approving on an out-of-date page brought old Spanish back as a manual correction. The page now sends the Spanish it showed, and the server answers "stale" when it is no longer the stored one.
- Nit: a manual correction no longer keeps `producer`, so it is not credited to Gemini.
- Tests added: approving through the service, the two-window case, publishing while saving.

The fixes were not reviewed again.
