---
id: S-037
title: "Remember the LRCLIB Retry-After wait across processes"
type: chore
status: approved
size: S
epic: Songs
depends_on: [S-034]
adrs: [ADR-0010]
needs: [architect, licensing-guardian]
created_at: 2026-12-19
---

# S-037 — Remember the LRCLIB Retry-After wait across processes

## User story
As a learner (the owner), I want the app to remember when LRCLIB told it to wait, whichever way I add a song (dev server or command line), so that I never get banned by asking again too soon and I always know how long to wait.

## Context
- From the S-034 licensing re-check (loop 1, 2026-12-19): the not-before deadline lives in memory per process. Each `pnpm content song-ingest` run is a new process and does not see a deadline set by the dev server or an earlier run. LRCLIB says clients must honor `Retry-After` and may be banned otherwise.
- Acceptable today for one owner retrying by hand. Required before the public release or any batch/automated ingestion (including S-035 and S-036 flows).
- Where the deadline is kept is a technical decision (for example a gitignored local file or the database); the owner only needs the behavior below.
- Method fit: no learner-facing change; `learning-designer` not needed.

## Acceptance criteria

AC1 — The wait survives a new process
Given LRCLIB answered 429 or 503 with a `Retry-After` and that deadline has not passed
When a new process (a `song-ingest` run, or the app after a restart) is asked to ingest a song
Then no request goes out to LRCLIB until the deadline passes
And the song ends `failed` with reason `lyricsUnavailable`

AC2 — Both entry points share it
Given the deadline was set by a request made through the API
When the owner runs `song-ingest` in the window (and the other way round)
Then both honor the same deadline and neither calls LRCLIB

AC3 — The CLI says how long to wait
Given the deadline has not passed
When `song-ingest` refuses to call LRCLIB
Then it prints how long is left in a human unit (for example seconds or minutes) and contains no lyric text

AC4 — Wait over, normal again
Given the deadline has passed
When a song is ingested
Then LRCLIB is called as usual, one request at a time, and the stored deadline no longer blocks

AC5 — Unreadable or missing record (negative)
Given the stored deadline is missing, corrupt, or cannot be read
When a song is ingested
Then the app proceeds safely: a missing record means no wait; an unreadable one never crashes ingestion and is treated by the rule the plan fixes (default wait or no wait), logged without lyrics

AC6 — Never earlier, never in git
Given a later 429/503 gives a shorter deadline than the one stored
Then the stored deadline is not moved earlier
And the stored record is never committed to git and holds no lyrics, only the time

## Out of scope
- Changing the jitter, the 60 s default, or the one-request-at-a-time queue (S-034 A1/A2).
- Any rate limiting for YouTube or Gemini.
- A UI showing the wait; only the CLI message and the existing status answer.
- Distributed locks across several machines (single owner, one machine).

## Open questions
- Where to keep the deadline (local file vs database), and whether the API's `failed/lyricsUnavailable` answer should also carry the time left. (architect)
- AC5 rule for an unreadable record: assume no wait, or the 60 s default? (architect / licensing-guardian)
- Does licensing want this before any other slice (for example before S-036 adds a search call)? (licensing-guardian / owner)

<!-- Sections below are appended by agents during the workflow -->

## Plan
(architect)

## Licensing
(licensing-guardian)

## Test map
| AC | Test | Status |
|----|------|--------|

## Owner decisions (Gate 1, 2026-12-19)
- Approved. Ships before S-036 (which adds a new LRCLIB search call).

## Handoffs
### product-owner — 2026-12-19
- Changed: story drafted from the S-034 licensing loop-1 re-check follow-up.
- How to verify: read the ACs.
- Open issues: see Open questions.

## Review
(code-reviewer)

## QA
(qa-engineer)
