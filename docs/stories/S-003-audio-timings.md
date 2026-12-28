---
id: S-003
title: "Chapter audio and verse timings for John 1"
type: feature
status: done
size: M
epic: Foundations
depends_on: [S-002]
adrs: [ADR-0005, ADR-0009]
needs: []
created_at: 2026-12-17
closed_at: 2026-12-28
approval: "Gates 1 and 2 delegated by the owner on 2026-12-17 (build the first working version autonomously; no push)"
---

# S-003 — Chapter audio and verse timings for John 1

## User story
As a learner, I want each verse linked to its audio, so that I can follow and repeat it.

## Acceptance criteria
AC1 — Timings
Given recognized words with timestamps and the verse texts
When they are aligned
Then every verse gets startMs < endMs, in order and without overlap, and the spoken heading is not part of verse 1

AC2 — Confidence
Given a verse whose words are poorly recognized
Then its confidence is below 0.8 and the report lists it

AC3 — Text match
Given a recording
When it is aligned
Then the report lists every word that differs from the text

AC4 — Playback
Given a browser requesting a byte range of the chapter audio
Then the app answers 206 with that range, and unknown or unsafe file names answer 404

## Out of scope
- Timing correction UI (S-015), cloud audio storage (S-018).

## Plan
Transformers.js Whisper (small.en) locally, cut at silences; Levenshtein alignment in TypeScript. Audio stays on local disk and is served by a Route Handler (ADR-0009).

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1-AC3 | `tests/unit/content.test.ts`; real run of `pnpm content align` | pass |
| AC4 | `tests/integration/audio.test.ts` | pass |

## Handoffs

## Review
### code-reviewer, loop 1 (2026-12-17): CHANGES_REQUESTED for the S-001..S-009 commit
- Fixed: `content check` now validates timings (order, overlap, confidence, pace); the heading can no longer leak into verse 1; an empty audio file answers 404.
- Implemented by the orchestrator, not by the assigned agents.
### code-reviewer, loop 2 (2026-12-17): APPROVE
