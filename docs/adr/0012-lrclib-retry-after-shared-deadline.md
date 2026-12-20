# ADR-0012: Shared LRCLIB Retry-After deadline in MongoDB

- **Status:** Accepted (owner, Gate 2 of S-037, 2026-12-19)
- **Date:** 2026-12-19
- **Deciders:** Owner (human), proposed by `architect`
- **Related stories:** S-037 (this decision), S-034 (ADR-0010), S-035 (`translator_usage`), S-036 (LRCLIB search), S-018 (hosting)

> Numbering: ADR-0011 exists on the unmerged `story/S-035-songs-gemini-translation` branch, so this is 0012.

## Context
- LRCLIB terms (https://lrclib.net/docs.md, checked 2026-12-19 by `licensing-guardian` in S-034): clients
  "must honor `Retry-After`" and may be temporarily banned otherwise (S-034 licensing A2).
- Today (ADR-0010, `docs/architecture.md` "Server") the not-before deadline is kept in memory on
  `globalThis.__lrclibNotBefore`: per process, lost on restart. Each `pnpm content song-ingest` run is a new
  process, and the dev server does not see a deadline set by the CLI (or the other way round).
- Both entry points already have MongoDB configured (`MONGODB_URI`, Atlas free cluster since 2026-12-17).
  The CLI's `song-ingest` itself does not touch the database today, so it works offline.
- The owner runs several sibling git worktrees on one machine (one per story/agent); each has its own
  gitignored folders but they all point at the same Atlas database.
- Hosting is undecided (S-018); Vercel-style serverless instances share no local disk.
- S-035 (unmerged) keeps the Gemini not-before in MongoDB (`translator_usage`, `$max`, never earlier).
- Solo developer, personal free app, ADR-0008 stack only (Next.js + MongoDB).

## Options considered
### Option A — MongoDB document, `$max` upsert
- Pros: one shared value for the dev server, `next start`, every CLI run and every worktree; survives
  restarts; works the same after hosting (S-018); same pattern as S-035; atomic "never earlier" with `$max`;
  testable with `mongodb-memory-server`; no new dependency.
- Cons: one extra read per LRCLIB call (one `_id` lookup) and one write per 429/503; `song-ingest` now
  depends on the database being reachable for the shared part (mitigated: unreadable = in-process deadline
  only, never a crash); a tiny new collection.
### Option B — gitignored local file (for example `.data/lrclib-not-before.json`)
- Pros: works offline; no database round trip.
- Cons: not shared across worktrees (each has its own `.data/`) nor across hosted instances; relative
  to the process cwd (dev server and CLI must start in the same folder); "never earlier" needs a
  read-modify-write with file locking or a race between two processes; a new local state location to
  keep out of git.
### Option C — do nothing (in-memory per process) and only print the wait in the CLI
- Pros: zero change.
- Cons: A2 is not met across processes; not acceptable before batch ingestion (S-035, S-036) or the public release.

## Decision
We choose **Option A**, because it is the only option where every process that can call LRCLIB on this
owner's setup (dev server, CLI, all worktrees, a future hosted instance) reads the same deadline, and
`$max` gives "never earlier" atomically without locks. The deadline lives in a new collection
`rate_limits`, one document `{ _id: "lrclib:notBefore", until: Date }`. The in-memory deadline stays as a
floor: the effective deadline is `max(memory, stored)`. A store that cannot be read or holds a non-date
value means **no extra wait** (the in-memory floor still applies), logged without lyrics, never a crash.
A failed write is logged and ignored (the in-memory deadline was already raised).

This amends ADR-0010 ("Shared logic" and the per-process note in `docs/architecture.md`): the LRCLIB
queue (A1) stays one-at-a-time **per process**; the Retry-After deadline (A2) becomes **shared across
processes**.

## Consequences
- Positive: A2 holds across processes and restarts; no new dependency or service; the shape matches
  S-035's not-before document, so a later chore can move `gemini:notBefore` into `rate_limits` if wanted.
- Negative / risks: offline `song-ingest` waits up to the bounded read timeout before going on; if Atlas
  is unreachable while another process holds a deadline, this process may call LRCLIB once inside the
  window (accepted: rare, one request, single owner). A value of a BSON type that sorts above Date
  would block `$max`; reads treat it as corrupt (no wait) and the owner deletes the document.
- Not changed: jitter, 60 s default, the one-request-at-a-time queue per process (two processes may each
  send one request at the same moment; S-037 out of scope, single owner).
- Follow-up: S-036 search calls go through the same queue and deadline; consider moving S-035's
  `gemini:notBefore` into `rate_limits` after both merge (optional).

## Verification
- S-037 tests AC1-AC6 pass: a deadline written by one "process" (fresh module state) blocks the next with
  zero LRCLIB calls; `$max` never moves it earlier; an unreadable store never throws.
- `licensing-guardian` confirms A2 across processes before the S-037 PR.
- Revisit when hosting is chosen (S-018) or if batch ingestion needs a cross-process A1 queue.
