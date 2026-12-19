# ADR-0010: Songs ingestion API

- **Status:** Accepted (owner, Gate 2 of S-034, 2026-12-19)
- **Date:** 2026-12-19
- **Deciders:** Owner (human), proposed by `architect`
- **Related stories:** S-034 (this slice), S-035 (automatic translation), S-036 (LRCLIB search), S-018 (auth + hosting)

## Context
- Songs are added today only by local scripts (`song-ingest`, then an in-session translation,
  `song-check`, `song-publish`; S-011). The owner wants to add a song with one HTTP request.
- Solo developer, personal and free app, single Next.js app + MongoDB Atlas free cluster (ADR-0008).
  No new runtime, queue or service may be added without an ADR and owner approval.
- The owner does not pay for translation APIs: Spanish lines are written by Claude in a session.
  So an API-added song cannot be published by the request; it must wait in a pending state.
- Lyrics are copyrighted and private (ADR-0006, S-011 licensing L1-L5): never in responses, logs or git.
- Hosting is undecided (S-018). Until then the app runs on `localhost` (`next dev` / `next start`).
- Ingestion is two outbound GETs, one at a time: YouTube oEmbed (title) and LRCLIB `/api/get/<id>`
  (synced lyrics). Normally 1-3 s; bounded by our own timeouts.
- Next.js 16.5 (installed) has a stable `after()` that runs a callback after the response, in the same
  process, best-effort, up to the route's `maxDuration`; it is supported on a Node.js server and on
  Vercel (via `waitUntil`). Source: `node_modules/next/dist/docs/app/api-reference/functions/after.md`
  and `.../guides/background-jobs.md`, read 2026-12-19. Cache Components is on, so routes must not
  export `runtime`.

## Options considered

### Where pending and failed songs live
#### Option A — `status` field on `songs`
- Pros: one collection; one document per song through its whole life.
- Cons: `Song` (lines with required `textEs` and `phrasePairs`) becomes a union; every reader
  (`listSongs`, `findSong`, future lyric mining and cards) must remember a status filter, and one
  missed filter shows a half-built song; the four published songs need a backfill on Atlas;
  the title index becomes `{status, title}`.
#### Option B — separate `song_ingestions` collection; `songs` stays published-only
- Pros: `songs`, `Song` and every learner query stay unchanged, so AC9 (not visible until published)
  holds by construction; no backfill of existing data; pending lines are dropped on publish.
- Cons: a second collection; the status lookup reads two collections; publishing writes two documents.

### Where the ingestion work runs
#### Option 1 — inside the request (answer 201/200 when done)
- Pros: simplest; no lost work; the status is final in the response.
- Cons: the request waits on two third-party calls (worst case = both timeouts); the story's contract is 202.
#### Option 2 — after the 202, with `after()`
- Pros: fast answer; built into Next.js, no new dependency; works on `localhost` and Vercel.
- Cons: best-effort: if the process stops, the attempt is lost and the record stays `ingested`.
#### Option 3 — durable queue (Workflow SDK or an external queue)
- Pros: retries and survives restarts.
- Cons: new dependency and storage for runs; far too much for a one-owner API that adds a few songs a month.

### Authentication
- Shared secret in `SONGS_API_TOKEN`, `Authorization: Bearer <token>`, compared in constant time.
  Real user auth is S-018. Options like OAuth or sessions are out of scope for this slice.

## Decision
We choose **Option B + Option 2 + bearer token**, because it keeps the learner side untouched
(no query on `songs` changes and no existing data is rewritten) and adds no dependency.

- **Endpoints** (Route Handlers, `src/app/api/songs/`): `POST /api/songs` (202 new attempt,
  200 existing song) and `GET /api/songs/[id]` (status). Both check the token before anything else.
- **Token:** read from `process.env.SONGS_API_TOKEN` only. Missing, empty or shorter than 32
  characters means not configured, and every request gets 401 (fails closed). Comparison:
  SHA-256 of both values, then `crypto.timingSafeEqual`. Same 401 body for every auth failure.
- **States:** `ingested` (accepted, fetching) → `pendingTranslation` | `failed`; `pendingTranslation`
  → `published` (only by the local `song-publish`). Failure reasons: `lyricsNotFound`,
  `lyricsUnavailable`, `videoUnavailable`, `interrupted`, `internalError`.
- **Identity and duplicates:** the song id is the YouTube video id, used as `_id` in both collections
  (unique by construction). A published song (in `songs`) or a non-failed ingestion answers with the
  existing id and status and writes nothing. Only `failed` (including a stale `ingested`, see below)
  starts a new attempt, through an atomic compare-and-set; concurrent requests produce one attempt.
- **Background work:** `after()` runs the fetches. Each attempt has a number; the worker only writes
  its result if the record is still that attempt in `ingested`. An `ingested` record older than
  5 minutes is reported as `failed / interrupted` and may be retried, so a lost `after()` never
  blocks a song.
- **Status precedence:** a document in `songs` means `published`; else the `song_ingestions` record;
  else 404.
- **Shared logic:** the fetch + parse code used by `song-ingest` moves to `src/server/` and is used by
  both the CLI and the API, so both produce the same lines, times, title and provenance.
- **Publishing stays local:** `content song-pull <videoId>` writes the pending song as the usual
  `source.json`; the owner's session writes `translation.json`; `song-check` and `song-publish` run
  as today. `song-publish` also marks the ingestion `published` and removes its copy of the lines.
- **Privacy:** responses carry only id, status, line count and reason code. Logs carry only event,
  song id, status and reason; validation errors of third-party payloads are never logged.

### Relation to ADR-0004 (translation)
ADR-0004 (Proposed) names the Claude API as primary translator. In practice the owner translates in a
Claude session at no cost, and this ADR keeps that as the only path (`pendingTranslation`). This ADR
does not change ADR-0004. S-035 must amend ADR-0004 (or supersede it) before automatic translation:
a translator port with "in-session" and "Gemini free tier" adapters, the `translation.method/model`
values each one stores, quota handling, and a licensing verdict on sending private lyrics to a third
party (including whether free-tier data is used to improve the provider's products). Not decided here.

## Consequences
- Positive: one request adds a song; learner pages and the four published songs are untouched;
  no new dependency or service; script and API share one ingestion path.
- Negative / risks: `after()` is best-effort (mitigated by attempt numbers and the 5-minute stale
  rule); a static token is only as safe as its storage (env only, rotate by changing the variable);
  publishing writes two documents (mitigated by status precedence: `songs` wins).
- Before the app is reachable from the internet (S-018), re-check: the token over HTTPS only,
  the platform's function duration for `after()`, and whether the API should stay enabled there.
- Follow-up: S-035 (ADR-0004 amendment + Gemini), S-036 (LRCLIB search), S-018 (hosting, auth).
- `docs/architecture.md` must be updated in the S-034 PR (songs are no longer pipeline-only).

## Verification
- S-034 tests: every AC1-AC12 passes, including two concurrent POSTs producing one record and
  identical output from script and API on the same fixtures.
- Revisit when hosting is chosen (S-018) or if an `interrupted` failure is seen more than once in normal use.
