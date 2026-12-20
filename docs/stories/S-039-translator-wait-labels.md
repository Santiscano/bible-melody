---
id: S-039
title: Songs translator - honest wait labels and log wording
type: chore
status: draft
size: S
epic: Songs
depends_on: [S-035]
adrs: [ADR-0011]
needs: []
created_at: 2026-12-19
---

# S-039 — Songs translator: honest wait labels and log wording

## User story
As a learner (the owner) following a song through ingestion, I want the "waiting" reason to say what is really happening, so that a short Google outage is not shown as a quota problem and a song I published myself does not look like lost work in the logs.

## Context
Follow-up of S-035 (loop-1 re-review nits 6 and 7, left open by the orchestrator). All other S-035 review findings (1-5) were fixed and re-verified.
- Nit 6: after a Google 503 the 60 s global wait is reported to later songs as `translatorQuotaExceeded` with a `retryAfter`. The wait is real, but the label is wrong; it should read `translatorUnavailable`.
- Nit 7: when a session publishes a song while its automatic attempt is queued, the log says `nothing published, source gone`, which reads like a loss. The wording is asserted by an S-035 AC test, so the test changes too.

## Acceptance criteria
AC1 — A 503 wait reads as unavailable
Given Gemini answered 503 for song A and a 60 s wait is in force
When song B is requested for translation during that wait
Then song B's status reason is `translatorUnavailable` with a `retryAfter` about 60 s ahead
And it is not `translatorQuotaExceeded`

AC2 — A 429 wait still reads as quota
Given Gemini answered 429 for song A and a wait is in force
When song B is requested during that wait
Then song B's status reason is `translatorQuotaExceeded` with the same `retryAfter` as before this story

AC3 — Daily cap label unchanged
Given the daily call cap is reached
When another song is requested
Then its reason is `translatorDailyCapReached` with the next Pacific midnight as `retryAfter`

AC4 — Source gone because a session published it
Given a song's automatic translation attempt is queued and the song is published by an in-session translation first
When the attempt runs
Then no Gemini call is made and the existing published song is untouched
And the log line reads `nothing to do, source gone` and contains no lyric text

AC5 — Wait state from before the deploy (edge)
Given a stored wait record written before this story, with no cause
When a song is requested during that wait
Then it reads `translatorQuotaExceeded` as today and nothing throws

## Out of scope
- Any new reason code beyond the existing ones, or UI copy changes.
- Recording the licensing decision or enabling real Gemini calls.
- Changing retry, cap or gap behavior.

## Open questions
- None.
