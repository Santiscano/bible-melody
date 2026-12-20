---
id: S-037
title: "Remember the LRCLIB Retry-After wait across processes"
type: chore
status: done
size: S
epic: Songs
depends_on: [S-034]
adrs: [ADR-0010, ADR-0012]
needs: [architect, licensing-guardian]
created_at: 2026-12-19
closed_at: 2026-12-19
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
(architect, 2026-12-19. ADR: [ADR-0012](../adr/0012-lrclib-retry-after-shared-deadline.md), Accepted; amends ADR-0010.)

### Decision summary
- **Store: MongoDB**, not a local file. One document `{ _id: "lrclib:notBefore", until: Date }` in a new
  collection `rate_limits`. Why: the dev server, every `song-ingest` run, every sibling worktree and a future
  hosted instance (S-018) all use the same Atlas database, while a gitignored file is per worktree and per
  cwd and needs file locking for "never earlier". Same shape and `$max` rule as S-035's `gemini:notBefore`.
- **Never earlier:** written with `updateOne({ _id }, { $max: { until } }, { upsert: true })`, retried
  once on duplicate key (11000), exactly as S-035 does. The in-memory `__lrclibNotBefore` stays as a floor:
  effective deadline = `max(memory, stored)`.
- **AC5 rule:** missing record → no wait. Unreadable record (database error, timeout, missing env, `until`
  not a Date) → **no extra wait** (the in-memory floor still applies), one log line, never a crash. Not the
  60 s default: an unreadable store almost always means Atlas is offline or unconfigured, and a 60 s
  default would block every offline or misconfigured CLI run for a reason LRCLIB never gave. Residual risk:
  one LRCLIB request inside another process's window while Atlas is down (single owner; accepted in ADR-0012).
  A failed write is logged and ignored (memory already raised).
- **API answer:** unchanged (`failed` / `lyricsUnavailable`, no time left). Story keeps "only the CLI
  message and the existing status answer". Adding `retryAfter` to the status answer (S-035 adds that field
  for the translator) is a possible follow-up, not this story.
- **Scope kept:** the one-request-at-a-time queue stays per process (A1, out of scope); jitter and 60 s
  default unchanged.

### 1. Impacted areas
- `src/schemas/songs.ts` — `RateLimit` Zod schema `{ _id: string, until: Date }`.
- `src/server/db/collections.ts` — `rateLimits()` accessor for `rate_limits`.
- `src/server/repositories/rate-limits.ts` (new) — `readLrclibNotBefore(): Promise<Date | null>` (projection
  `{ until: 1 }`, `maxTimeMS: 2000`; throws on a non-Date `until`, so the caller treats it as unreadable)
  and `raiseLrclibNotBefore(until: Date): Promise<void>` (`$max` upsert, one retry on 11000).
- `src/server/services/songs/sources.ts` — a store port
  `LrclibDeadlineStore = { read(): Promise<number | null>; raise(untilMs: number): Promise<void> }`,
  default = the Mongo repository, injectable as `FetchSongSourceOptions.deadlines` (unit tests).
  Inside the queue task, before the call: `read` (errors caught → `null` + log) → if
  `now < max(memory, stored)` return `lyricsUnavailable` with `retryAtMs`, zero LRCLIB calls. On 429/503:
  `holdOff` raises memory as today, returns `until`, then `await raise(until)` (errors caught + log) before
  the task ends, so the next queued task and other processes see it. Failure result gains an optional
  `retryAtMs?: number`, set only for a deadline (refused, or just set by 429/503). `resetLrclibBackoffForTests`
  stays sync and only clears memory (the DB record is cleared by `setupTestDb`'s per-test `deleteMany`).
- `scripts/content/lib/songs.ts` — pure `formatWait(ms)` ("45 s", "2 min 5 s", "1 h 3 min"; rounds up, never
  "0 s"); `ingestSongToFile` takes optional `deadlines` (tests) and, when `retryAtMs` is set, throws
  `Song not ingested: LRCLIB asked to wait, try again in <formatWait> (lyricsUnavailable)`. No lyric text.
- `scripts/content/cli.ts` — no logic change (`closeDb()` already runs at the end; `song-ingest` now opens
  the client through the store). Usage comment unchanged.
- `src/server/services/songs/ingestion.ts` — no change (ignores `retryAtMs`).
- Docs: `docs/architecture.md` line 48 (deadline shared across processes in `rate_limits`, queue still per
  process) and the Data model list (`rate_limits`). ADR-0010 is not edited (accepted); ADR-0012 amends it.
- Logging (no lyrics, no error messages of third-party payloads): `[lrclib] deadline store unreadable: <error.name>`
  and `[lrclib] deadline store write failed: <error.name>`.

### 2. Document model changes
- New collection `rate_limits`, one document: `{ _id: "lrclib:notBefore", until: Date }`. No other fields
  (no song id, no lyrics, no request data). Lookup by `_id` only → no new index.
- No change to `songs`, `song_ingestions` or any existing document; no backfill.
- Note for merge order: S-035 adds `translator_usage` with the same `{ _id, until }` shape. Both can coexist;
  folding `gemini:notBefore` into `rate_limits` is an optional later chore.

### 3. Contract changes
- No Route Handler or Server Action change. `POST /api/songs` / `GET /api/songs/[id]` answers are unchanged.
- Internal: `fetchSongSource(link, lrclibId, { fetch?, timeoutMs, random?, deadlines? })`; failure result
  `{ ok: false; reason; retryAtMs?: number }`. `ingestSongToFile(link, lrclibId, { dir?, fetch?, deadlines? })`.

### 4. Storage impact
- One document, about 60 bytes. Ops: +1 `_id` read per LRCLIB call, +1 write per 429/503. Negligible on the
  free cluster. No binaries, no raw payloads, no lyrics in MongoDB from this story.

### 5. Task list (in order)
| # | Owner | Task | Depends | Done when |
|---|-------|------|---------|-----------|
| T1 | `qa-engineer` | Write AC1-AC6 tests first (see Test strategy). Add `tests/helpers/lrclib-deadlines.ts` (in-memory fake store, and a failing one). Update existing `tests/unit/song-sources.test.ts` to inject the fake store (unit tests must never reach a real database) and adjust any `toEqual` on failure results for the optional `retryAtMs`. | — | New tests fail for the right reason (red); existing tests still compile |
| T2 | `backend-dev` | Schema, collection accessor, `repositories/rate-limits.ts`, store port + read/raise in `sources.ts`, `retryAtMs`, `formatWait` + CLI message, `docs/architecture.md` (line 48 + data model). | T1 | All T1 tests green; `pnpm typecheck`, `pnpm lint`, `pnpm test` green; no lyric text in any new log line |
| T3 | `qa-engineer` | Green run, fill `## Test map`. Manual smoke (a real 429 cannot be forced): one real `song-ingest` with Atlas reachable (works as before) and one with `MONGODB_URI` unset (logs "unreadable", still ingests, no crash). | T2 | Test map complete; manual notes in `## QA` |
| T4 | `licensing-guardian` | Light re-check: A2 now met across processes (code + tests read only). | T2 | Verdict in `## Licensing` |

T3 and T4 can run in parallel after T2. No `frontend-dev`, `content-engineer`, `alignment-engineer` or
`translation-engineer` work. `pnpm e2e` is unaffected (no UI change) but runs for the DoD.

### 6. Test strategy
"New process" is simulated by `resetLrclibBackoffForTests()` (clears memory, as a fresh process has none)
while the `rate_limits` document stays.

| AC | Level | Location | What |
|----|-------|----------|------|
| AC1 | integration | `tests/integration/lrclib-deadline.test.ts` (new, `setupTestDb`) | 429 with `Retry-After: 120` → reset memory → next `fetchSongSource` makes 0 LRCLIB calls, `lyricsUnavailable`; via the API path the record ends `failed/lyricsUnavailable` |
| AC2 | integration | same file | API `POST` + `drain()` gets 429 → reset memory → `ingestSongToFile` makes 0 LRCLIB calls; and the reverse (CLI 429 → reset → `POST` → `failed/lyricsUnavailable`, 0 calls) |
| AC3 | unit + integration | `tests/unit/song-wait-format.test.ts`; AC2 file | `formatWait` rounds up to whole seconds: 1 → "1 s", 59 001 → "1 min", 125 000 → "2 min 5 s", 3 780 000 → "1 h 3 min"; `ingestSongToFile` rejects with "try again in" and the message contains none of the fixture lyric lines |
| AC4 | integration | same file | stored `until` in the past → exactly one LRCLIB call, ok result; existing A1 serial-queue tests stay green |
| AC5 | unit + integration | `tests/unit/song-sources.test.ts`; same integration file | no record → call goes out; `until: "garbage"` → call goes out, no throw, one log line without lyrics; store `read` rejects → call goes out, no throw; store `raise` rejects after a 429 → no throw and the in-memory deadline still blocks the next call |
| AC6 | integration | same file | stored deadline 10 min ahead, then a 429 with `Retry-After: 5` → stored `until` unchanged; the stored document's keys are exactly `_id`, `until`; no file is written outside the songs data folder |

### 7. Risks & mitigations
- **Atlas down while another process holds a deadline** → one request inside the window. Accepted (AC5 rule,
  ADR-0012); the in-memory floor still protects within the process.
- **Offline `song-ingest` is slower** (up to the client's 5 s server selection + 2 s read) before it goes on.
  Accepted; it fails on LRCLIB anyway when truly offline.
- **Unit tests reaching a real database** through the default store if `MONGODB_URI` happens to be in the
  shell env. Mitigation: T1 injects a fake store in every unit test of `fetchSongSource`.
- **Corrupt `until` of a BSON type above Date** would make `$max` keep it. Reads treat it as no wait; the owner
  deletes the document. Very unlikely (only our code writes it).
- **A huge stored deadline** (bad clock, bad header) blocks LRCLIB until it passes. The CLI prints the time left,
  so it is visible; the owner can delete the document. No cap added (a cap could shorten a real `Retry-After`).
- **Merge order with S-035**: both touch `collections.ts` and `src/schemas/songs.ts` → small textual conflict,
  resolve by keeping both accessors and schemas.

### 8. Needs licensing review?
**Yes, light:** `licensing-guardian` confirms A2 is met across processes (T4). No new source or terms.

## Licensing
(licensing-guardian, 2026-12-19. Light re-check of S-034 A2; code and tests read only, branch commit 884b5b7.)

Verdict: **PASS with conditions.** No new source and no new terms. LRCLIB terms not re-researched: nothing in
the code contradicts the S-034 record (https://lrclib.net/docs.md, checked 2026-12-19: clients "must honor
`Retry-After`", wait at least that long, jitter up to 30%, ignoring it "may result in a temporary ban").

| Item | Source | Terms link (checked) | Conditions | Private v1 | Public release |
|------|--------|----------------------|------------|------------|----------------|
| Synced lyrics (A2 across processes) | LRCLIB | https://lrclib.net/docs.md (2026-12-19, per S-034) | Honor `Retry-After` in every process; lyrics stored privately only (unchanged) | OK | Unchanged from S-034 (lyrics stay private; this story removes the A2 "batch/automated" blocker while Atlas is reachable) |

Evidence:
- Shared, never shortened: deadline kept in MongoDB `rate_limits` `{ _id: "lrclib:notBefore", until }`, written with `$max` upsert and one retry on duplicate key (`src/server/repositories/rate-limits.ts:23-33`). Effective wait = `max(memory, stored)` read before every LRCLIB call, inside the queue (`src/server/services/songs/sources.ts:116-123`). A 429/503 raises memory then awaits the store write before the task ends (`sources.ts:129-136`); jitter only lengthens the wait (`sources.ts:72-77`).
- Both entry points use it: the API calls `fetchSongSource` with no `deadlines` override, so the Mongo store is the default (`src/server/services/songs/ingestion.ts:59-61`, `sources.ts:92`); the CLI passes `options.deadlines`, undefined outside tests (`scripts/content/lib/songs.ts:103-107`). Tests: `tests/integration/lrclib-deadline.test.ts:126-156` (AC2 both directions, 0 LRCLIB calls), `:90-104` (new process), `:246-270` (AC6 never earlier, races).
- CLI message rounds up, never "0 s", so it never advises retrying early (`scripts/content/lib/songs.ts:80-88`, `:108-111`).
- No lyrics or request data stored or logged: stored document holds only `_id` and `until` (`rate-limits.ts:26`; test `lrclib-deadline.test.ts:271`); the two new log lines carry only the error class name (`sources.ts:81`, `:120`, `:134`).

Conditions (not blockers for merge):
1. Cross-process protection holds only while Atlas is reachable. If the store is unreadable, the process falls back to its own memory (AC5 rule, ADR-0012), so one request could go out inside another process's window. Accepted for single-owner v1; before any automated/batch ingestion on the public release, keep Atlas reachable or revisit.
2. The one-request-at-a-time queue (A1) is still per process: the CLI and the dev server running at the same moment may send two concurrent requests. Out of scope here; keep manual, one-at-a-time use until a follow-up covers it.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1 | tests/integration/lrclib-deadline.test.ts::"AC1 a 429 with Retry-After is stored; after a restart no LRCLIB call goes out", "AC1 a 503 without Retry-After stores the 60 s default", "AC1 through the API the song ends failed/lyricsUnavailable with zero LRCLIB calls"; tests/unit/song-sources.test.ts::"AC1 a stored future deadline blocks the call even with empty memory", "AC1 a 429 writes the deadline (with its jitter) to the store" | PASS |
| AC2 | tests/integration/lrclib-deadline.test.ts::"AC2 set by the API, the CLI honors it...", "AC2 set by the CLI, the API honors it..." | PASS |
| AC3 | tests/unit/song-wait-format.test.ts::"AC3 formatWait" (table); tests/integration/lrclib-deadline.test.ts::"AC3 the refusal names the time left..." | PASS |
| AC4 | tests/integration/lrclib-deadline.test.ts::"AC4 ..." (3 tests); tests/unit/song-sources.test.ts::"AC4 a stored deadline in the past does not block" | PASS |
| AC5 | tests/unit/song-sources.test.ts::"AC5 ..." (4 tests); tests/integration/lrclib-deadline.test.ts::"AC5 ..." (4 tests) | PASS |
| AC6 | tests/integration/lrclib-deadline.test.ts::"AC6 ..." (5 tests) | PASS |

## Owner decisions (Gate 1, 2026-12-19)
- Approved. Ships before S-036 (which adds a new LRCLIB search call).

## Owner decisions (Gate 2, 2026-12-19)
- Plan approved; ADR-0012 accepted.

## Handoffs
### product-owner — 2026-12-19
- Changed: story drafted from the S-034 licensing loop-1 re-check follow-up.
- How to verify: read the ACs.
- Open issues: see Open questions.

### qa-engineer — 2026-12-19
- Changed: tests/helpers/lrclib-deadlines.ts (memoryDeadlines, failingDeadlines), tests/integration/lrclib-deadline.test.ts (new), tests/unit/song-wait-format.test.ts (new), tests/unit/song-sources.test.ts (injects a fresh fake store per test through a local wrapper; the two A2 toEqual on a 429 result now include retryAtMs).
- RED evidence: song-wait-format 13 fail (formatWait is not a function); song-sources 7 fail (3 adjusted A2 tests, 2 AC5 log tests, 2 AC1 store tests; the other 28 pass); lrclib-deadline.test.ts fails at import (Cannot find package @/server/repositories/rate-limits). Full suite: 21 failed, 523 passed; the only unrelated failure is tests/unit/repo-hygiene.test.ts (S-035 .env.example GEMINI_LYRICS_OPT_IN), which fails with or without this story.
- Contract pinned for backend-dev T2:
  - `@/server/repositories/rate-limits` exports `readLrclibNotBefore(): Promise<Date | null>` (missing -> null; non-Date until -> rejects) and `raiseLrclibNotBefore(until: Date)`; collection `rate_limits`, document `{ _id: "lrclib:notBefore", until: Date }` only, `$max` semantics, safe under concurrent raises.
  - `FetchSongSourceOptions.deadlines?: { read(): Promise<number | null>; raise(untilMs: number): Promise<void> }`; default is the Mongo store.
  - Failure result carries `retryAtMs` (epoch ms, = max(memory, stored)) when refused by a deadline AND when this call just got a 429/503 (with jitter); other failures have no `retryAtMs` key.
  - A 429/503 awaits `raise(until)` before returning; read/raise errors never throw. Logs exactly `[lrclib] deadline store unreadable: <error.name>` / `[lrclib] deadline store write failed: <error.name>`, never the error message or lyrics; a non-Date stored until counts as unreadable (one log line) and means no extra wait.
  - `formatWait(ms)` exported from scripts/content/lib/songs.ts: ceil to whole seconds, min "1 s", "45 s", "1 min", "2 min 5 s", "1 h", "1 h 3 min".
  - `ingestSongToFile` throws `Song not ingested: LRCLIB asked to wait, try again in <formatWait> (lyricsUnavailable)` when retryAtMs is set (time left = retryAtMs - now), writes no file; other failures keep the old message.
- Open issue: unit tests pass `deadlines` which does not type-check until T2 adds the option.

### backend-dev — 2026-12-19
- Changed: src/schemas/songs.ts (`RateLimit`), src/server/db/collections.ts (`rateLimits()`), src/server/repositories/rate-limits.ts (new: `readLrclibNotBefore` with `maxTimeMS` 2000 and a throw on a non-Date `until`; `raiseLrclibNotBefore` with `$max` upsert and one retry on 11000, mirroring `pushNotBefore`), src/server/services/songs/sources.ts (`LrclibDeadlineStore`, `deadlines` option, effective deadline = max(memory, stored), `retryAtMs` on refusal and on a fresh 429/503, `raise` awaited before the task ends, the two pinned log lines with the error class name only), scripts/content/lib/songs.ts (`formatWait`, CLI refusal message, `deadlines` option), docs/architecture.md (per-process note and `rate_limits` data model).
- Decisions: no Plan deviation; no new index (lookup by `_id`); `cli.ts` needed no change; jitter, 60 s default and the queue untouched.
- How to verify: `vitest run` (only the known S-035 `.env.example` hygiene test fails), `tsc --noEmit`, `eslint .`.

### qa-engineer (T3) — 2026-12-19
- Changed: only this story file (`## Test map` statuses, `## QA`).
- Result: full green except the known S-035 hygiene test; e2e 15 passed; AC1-AC6 all PASS.
- Open issues: owner smoke (see `## QA`); T4 licensing re-check pending.

## Review
(code-reviewer, 2026-12-19. Diff `main...HEAD`, S-037 commits f9fc3c6..c45d106.)

Verdict: **APPROVE**

Checked: every change traces to the story; ADR-0012 followed (Mongo `rate_limits`, `$max` upsert with one
retry on 11000, effective deadline `max(memory, stored)` read inside the queue before each call, `raise`
awaited before the task ends). Unreadable store: caught, one log line with the error class name only, no
extra wait; failed write logged and ignored, memory still blocks. Stored document is `{ _id, until }` only;
no lyrics, error messages or request data logged or stored. Projection + `maxTimeMS` on the `_id` lookup, no
new index needed. Unit tests inject an in-memory store through a wrapper, so they never reach a real DB.
`formatWait` rounds up and never prints "0 s"; CLI message matches the plan and carries no lyric text. A1
queue, jitter and 60 s default unchanged. `docs/architecture.md` accurate. Re-run: the 5 songs/LRCLIB test
files 118/118 pass; `tsc --noEmit` and `eslint` on the changed files clean.

Findings:
1. nit — `src/server/services/songs/sources.ts:92` and `scripts/content/lib/songs.ts:15`: lines exceed the
   Prettier `printWidth` 100 (committed bytes, not CRLF noise). Fix: run `pnpm format` on these two files.
2. nit — `tests/unit/song-sources.test.ts:302`: the name says "with its jitter" but `random: () => 0`, so
   no jitter is applied (expected value is exactly 120 s). Fix: rename to "a 429 writes the deadline to
   the store", or use `random: () => 0.5` and expect 138 s.
3. minor — owner manual smoke (`## QA`, both runs) is still pending; the AC5 behavior is covered by tests,
   so it is not blocking, but record the result before closing.

## QA
(qa-engineer, T3, 2026-12-19) Node 24 binary, worktree `bible-melody-S-037`.

Commands and observed results:
- `vitest run` (full): 1 failed, 562 passed (36 files; 35 pass). The only failure is `tests/unit/repo-hygiene.test.ts` "AC6 .env.example names GEMINI_LYRICS_OPT_IN with no value" (S-035, owner action, also on main; not touched here).
- `vitest run tests/integration/lrclib-deadline.test.ts tests/unit/song-wait-format.test.ts tests/unit/song-sources.test.ts`: 3 files, 67 tests passed.
- `next typegen` then `tsc --noEmit`: types generated, no errors.
- `eslint .`: 0 errors, 2 warnings (unused `parseLrc` in `scripts/content/cli.ts`, unused `pairs`), not from this story.
- `next build`: succeeded.
- `playwright test`: 15 passed, 1 skipped. `tests/e2e/server.ts` uses `MongoMemoryServer` and overrides `MONGODB_URI`, so Atlas is never touched. Needed `node_modules/.bin` on PATH (Playwright webServer runs `tsx`).

Manual smoke:
- Not run. Every smoke needs a real LRCLIB request and/or Atlas, which this run may not use (no `.env` reads, no Atlas writes). A real 429 cannot be forced anyway.
- Left for the owner (with real env loaded):
  1. Atlas reachable: `pnpm content song-ingest <youtube link> <lrclib id>`. Expect it to work as before.
  2. `MONGODB_URI` unset, e.g. `env -u MONGODB_URI pnpm content song-ingest <youtube link> <lrclib id>`. Expect the log line `[lrclib] deadline store unreadable: <ErrorName>`, no crash, and the song ingests (AC5 no-wait rule).
  The unreadable/no-crash behavior is already covered by the AC5 unit and integration tests.

Exploratory notes: no UI change. The deadline is a single `{ _id, until }` document (AC6 tests assert exact keys and no file written). The residual risk (one LRCLIB request inside another process's window while Atlas is down) is accepted in ADR-0012.

Verdict: PASS. All six ACs are proven by automated tests. The only red test is the known S-035 `.env.example` owner action. The manual smoke is optional for the owner.
