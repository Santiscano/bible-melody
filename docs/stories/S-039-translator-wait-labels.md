---
id: S-039
title: "Songs translator: honest wait labels and log wording"
type: chore
status: in-review
size: S
epic: Songs
depends_on: [S-035]
adrs: [ADR-0011]
needs: []
created_at: 2026-12-28
---

# S-039 — Songs translator: honest wait labels and log wording

## User story
As the owner, I want a waiting song to say why it really waits, so that I do not look for a quota problem when Google simply did not answer.

## Acceptance criteria
AC1 — A 503 wait is not a quota
Given Google answered 503 and the 60 s wait is active
When another song, or an owner retry, is refused by that wait
Then its reason is `translatorUnavailable`, with the instant to retry in the retry answer

AC2 — Quota waits are unchanged
Given a 429 wait, or a wait stored before this story
Then the reason is still `translatorQuotaExceeded`; the latest instant keeps its own cause

AC3 — Honest log
Given an attempt ends because the song was published or removed meanwhile
Then the log says so, and never says this attempt published it

## Plan
`translator_usage` `gemini:notBefore` gets an optional `reason`, written atomically with the latest `until`. The gate answers that reason. `publishSong`'s `written` decides the log line. No migration: a missing reason is a quota wait.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1 | `songs-auto-translation.test.ts` (S-039 AC1), `gemini-translator.test.ts` | pass |
| AC1, AC2 | `translator-usage.test.ts` | pass |
| AC3 | `songs-auto-translation.test.ts` (source gone) | pass |

## Owner decisions (2026-12-28)
- The owner asked for every pending story to be finished in one run. Gate 1 and Gate 2 are recorded under that blanket approval; no individual review of this story or plan took place. Gate 3 (merge) stays with the owner.

## Review
### code-reviewer (2026-12-28): APPROVE
- Comment about `retryAfter` corrected. Not covered by a test: the song published by hand while the translator is answering.
