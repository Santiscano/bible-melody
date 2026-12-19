---
id: S-034
title: "Songs ingestion API: add a song with one authenticated request"
type: feature
status: done
size: L
epic: Songs
depends_on: [S-011]
adrs: [ADR-0004, ADR-0006, ADR-0008, ADR-0010]   # ADR-0010 "Songs ingestion API" proposed at /plan-story
needs: [architect, licensing-guardian]
created_at: 2026-12-19
closed_at: 2026-12-19
---

# S-034 — Songs ingestion API: add a song with one authenticated request

## User story
As a learner (the owner), I want to add a worship song by sending its YouTube link and LRCLIB id to the app, so that I can get it ready for study without running the content pipeline by hand, and see it in Canciones once its Spanish lines are translated and checked.

## Context
- Today a song is added only with `pnpm content song-ingest`, `song-translate`, `song-check` and `song-publish` (S-011). `docs/architecture.md` states songs are not added by an endpoint; this story changes that, so the docs must be updated.
- The owner does not pay for translation APIs (memory: no paid API). The Spanish lines are therefore written by Claude in a session. This slice keeps that procedure and makes the API hand over to it through a `pendingTranslation` state.
- Automatic translation with the Gemini free tier is the next slice (S-035), kept apart on purpose: it needs its own licensing verdict (lyrics sent to Google) and it must not block this slice.
- Lyrics and translations are private (ADR-0006, S-011 licensing L1-L5). Nothing in this story may expose them in API responses, logs or git.
- The API is for the owner only and protected by a secret token. It is not user authentication (S-018). Until S-018 ships, the app is reached on localhost only.
- Method fit: no card, stage or scheduling behavior changes, so no `learning-designer` input is needed. Spanish lines keep the existing faithful-mirror rules (ADR-0004, `faithful-translation`).
- Storage: one song is about 13-33 KB (S-011 handoff). A song that is still pending adds at most the same, so ten pending songs stay far under the 512 MB cap.

## Acceptance criteria

AC1 — Ingest a song
Given a valid token, a YouTube link to a video not yet in the app, and an LRCLIB id that has synced lyrics
When the owner sends the add-song request
Then the response is 202 Accepted with a `songId` and a `status`
And, once ingestion finishes, the song's status is `pendingTranslation`
And the song has its lyric lines with start and end times, the video title read from YouTube, and provenance for the video and the lyrics (same facts S-011 stores)
And no Spanish line exists yet

AC2 — Optional fields
Given the add-song request also carries `title`, `artist` and `offsetMs` of 1500
When ingestion finishes
Then the song keeps that title and artist instead of the LRCLIB ones, and an offset of 1500 ms
And a request with an `offsetMs` beyond 10 s either way is refused with 422 and stores nothing (10 s is the most the app already accepts)

AC3 — Status lookup
Given a song that was accepted
When the owner asks for its status with a valid token
Then the answer holds the `songId`, one of `ingested`, `pendingTranslation`, `published` or `failed`, and its line count once known
And a `failed` answer carries a short reason code (for example `lyricsNotFound`, `lyricsUnavailable`, `videoUnavailable`) and no lyric text

AC4 — Token required (negative)
Given a missing or wrong token on either request
When the owner sends the add-song request or the status request
Then the answer is 401, and nothing is stored or revealed (a song id that exists and one that does not give the same answer)
And, given the token is not configured on the server at all, every request is refused (the API fails closed, never open)

AC5 — Invalid input (negative)
Given a link that is not a YouTube video link (another host, a playlist, text), or an LRCLIB id that is not a number, or no LRCLIB id
When the owner sends the add-song request
Then the answer is 422 naming the field, and nothing is stored
And no request leaves the server to YouTube or LRCLIB

AC6 — No duplicates
Given a song with the same YouTube video is already in the app (in any state except `failed`)
When the owner sends the add-song request again, even twice at the same moment
Then there is still exactly one song for that video
And the answer carries the existing `songId` and its current status, and the stored offset, title and lines are not overwritten

AC7 — Lyrics not found or LRCLIB down (negative)
Given an LRCLIB id that does not exist, has no synced lyrics, or LRCLIB does not answer
When ingestion runs
Then the song ends as `failed` with reason `lyricsNotFound` or `lyricsUnavailable`
And nothing partial is visible to the learner
And sending the same request again later is allowed and starts a new attempt (a `failed` song never blocks a retry)

AC8 — Video unavailable (negative)
Given a YouTube link whose video is private, removed or not found by YouTube's title lookup
When ingestion runs
Then the song ends as `failed` with reason `videoUnavailable` and nothing is visible to the learner

AC9 — Not visible until published
Given a song in `pendingTranslation` or `failed`
When the learner opens Canciones, the home page, or the song's own page
Then the song is not listed and its page is not found
And songs already published (the four TAYA songs) are unchanged

AC10 — Translation in session completes it
Given a song in `pendingTranslation`
When the owner has Claude write the Spanish lines in a session and publishes with the existing procedure (translate, check, publish by video id)
Then the song passes the same checks as today (every line has Spanish, phrase pairs rebuild the English, glossary respected, repeated lines share one translation)
And its status becomes `published` and it appears in Canciones with its offset kept
And, given a translation that fails the checks, publishing is refused, the status stays `pendingTranslation` and the reasons are shown to the owner

AC11 — Same behavior from scripts and API
Given the same video link and LRCLIB id
When the song is added once through `pnpm content song-ingest` and once through the API (on a clean database each time)
Then both produce the same lines, times, title and provenance
And the existing script commands keep working with the same output as before this story

AC12 — Private data stays private
Given any request, answer or server log produced by this API
Then it never contains lyric text, Spanish lines or the token value
And the token is read from the environment only, with an entry in `.env.example` and no value in git

## Out of scope
- Automatic translation (Gemini free tier, the `Translator` port and its adapter, quota handling): S-035. Here the port is not required; `pendingTranslation` is the only way forward.
- Searching LRCLIB by title and artist when no `lrclibId` is sent: S-036. Here a missing id is a 422.
- Any change to how songs look or play, offset editing UI, saving lyric lines to the deck (S-013).
- Real user authentication, sessions, deploy and hosting choice (S-018). Only the secret token.
- Tap-to-sync for songs without synced lyrics (as in S-011).
- A web form or page for adding songs; the owner calls the API.
- Batch adding many songs in one request; rate limiting beyond what one owner needs.
- Downloading or storing any audio or video (never; embed only).

## Open questions
- Slicing: this story deliberately leaves Gemini out (S-035) and the LRCLIB search out (S-036), so the API is useful the day it ships. Is that split OK, or do you want the Gemini translation inside this story? (Owner)
- Is the ingestion work done inside the request or after answering 202? The 202 contract assumes it can finish after the answer, which depends on where the app runs (hosting is undecided, S-018). `architect` decides in the ADR; the ACs hold either way because they only check the status.
- Re-sending a link for a `failed` song starts a new attempt (AC7). Should a `pendingTranslation` song also be re-ingestable (for example to pick up fixed lyrics)? The story says no (AC6); confirm. (Owner)
- A new ADR "Songs ingestion API" is needed (states, token auth, where long work runs, indexing by video). ADR-0004 also names Claude as primary translator while the owner uses in-session translation; `architect` should record this in the same ADR or amend ADR-0004. (architect)
- `licensing-guardian`: re-confirm that an API-triggered fetch from LRCLIB and YouTube's title lookup keeps S-011 conditions L3 (one request at a time, descriptive user agent) and Y3 (only id and title stored from YouTube). (licensing-guardian)
- Doc updates in the same PR: `docs/architecture.md` (songs are no longer pipeline-only), `docs/adr/` (new ADR), `.env.example`.

## Plan
(architect, 2026-12-19) Decision record: **ADR-0010 Songs ingestion API (Proposed)**. Next.js 16.5.3
guides read: `functions/after.md`, `guides/background-jobs.md`, `file-conventions/route.md`
(Cache Components: no `runtime`/`revalidate` exports).

### Summary of the design
- Pending and failed songs live in a **new collection `song_ingestions`**; `songs` stays
  published-only. No learner query, `Song` schema or existing document changes, so AC9 holds by
  construction and the four TAYA songs are untouched (ADR-0010, option B).
- `POST /api/songs` validates, dedupes and answers **202** at once; the two outbound fetches run in
  **`after()`** (ADR-0010, option 2). A stale `ingested` (> 5 min) counts as `failed/interrupted`.
- Song id = YouTube video id = `_id` in both collections (unique by construction; the existing
  `songs {youtubeVideoId:1}` unique index stays).
- Script and API share one fetch+parse function (`fetchSongSource`) → AC11 parity.
- Publishing stays local: new `content song-pull <videoId>` writes `source.json` from the pending
  record, then the usual in-session translation → `song-check` → `song-publish`.

### 1. Impacted areas
| Path | Change |
|------|--------|
| `src/schemas/songs.ts` (new) | `SongSource`, `SongIngestion`, `AddSongInput`, `SongStatusAnswer`, reason codes |
| `src/server/domain/lrc.ts` (new) | `parseLrc`, `repeatsOnce` moved unchanged from `scripts/content/lib/lrc.ts` (that file re-exports or is removed; imports updated) |
| `src/server/services/songs.ts` → `src/server/services/songs/index.ts` | Moved unchanged (import path `@/server/services/songs` stays the same) |
| `src/server/services/songs/sources.ts` (new) | `fetchSongSource(link \| videoId, lrclibId, { fetch, timeoutMs })` → `{ ok: true, source } \| { ok: false, reason }`; LRCLIB user agent constant moves here |
| `src/server/services/songs/ingestion.ts` (new) | `startIngestion(input, { schedule })`, `runIngestion(videoId, attempt)`, `getIngestionStatus(id)` |
| `src/server/auth/api-token.ts` (new) | `isAuthorized(request)`: env read, fail closed, SHA-256 + `timingSafeEqual` |
| `src/server/repositories/song-ingestions.ts` (new) | insert, retry CAS, finish attempt, find, `markIngestionPublished`, `findPendingSource` |
| `src/server/repositories/songs.ts` | add `songExists(id)` (projection `_id` only) |
| `src/server/db/collections.ts` | add `songIngestions` |
| `src/app/api/songs/route.ts` (new) | `POST` |
| `src/app/api/songs/[id]/route.ts` (new) | `GET` |
| `scripts/content/lib/songs.ts` (new) | `ingestSongToFile`, `pullSong`, `buildSong` moved out of `cli.ts` so they are testable; `buildSong` honours optional `title`, `artist`, `offsetMs` |
| `scripts/content/cli.ts` | `song-ingest` uses `fetchSongSource`; new `song-pull`; `song-publish` calls `markIngestionPublished`; usage line |
| `.env.example`, `docs/architecture.md`, `tests/e2e/server.ts` | `SONGS_API_TOKEN=` (no value); songs no longer pipeline-only, new endpoints, `song_ingestions`; e2e seed + token |

No `src/components` or page changes.

### 2. Document model changes
New collection **`song_ingestions`** (Zod `SongIngestion` in `src/schemas/songs.ts`):
```
{
  _id: string            // YouTube video id, /^[\w-]{11}$/
  status: "ingested" | "pendingTranslation" | "failed" | "published"
  reason?: "lyricsNotFound" | "lyricsUnavailable" | "videoUnavailable" | "interrupted" | "internalError"
  attempt: number        // +1 on each retry; the worker writes only if still this attempt
  request: { lrclibId: number, title?: string, artist?: string, offsetMs?: number }
  title?: string; artist?: string; offsetMs: number   // resolved: request override ?? LRCLIB; offset default 0
  lineCount?: number
  source?: SongSource    // only while pendingTranslation; $unset on publish
  startedAt: Date; updatedAt: Date
}
```
`SongSource` = the current `source.json` shape of `cli.ts` (videoId, videoUrl, videoTitle,
channelTitle, fetchedAt, lrclib{id,url,artistName,trackName,duration}, lines[{idx,startMs,endMs,textEn}])
plus optional `title`, `artist`, `offsetMs` (written only by `song-pull`). Existing `source.json`
files stay valid (new fields optional).

- Embedded: lines inside the ingestion record (read together, one record per song).
- Indexes: none new. Every query is by `_id`. `ensureIndexes` unchanged.
- `songs`: no change, no backfill. Hidden-until-published is structural: learner code never reads `song_ingestions`.
- Status precedence (`getIngestionStatus`): `songs` has `_id` → `published` (+ `lineCount`);
  else ingestion record (`ingested` with `updatedAt` older than 5 min → `failed/interrupted`); else 404.
- Dedupe algorithm (`startIngestion`): (1) `songExists` → 200 `published`. (2) `insertOne`
  `{_id, status:"ingested", attempt:1}` → schedule → 202. (3) On E11000: `findOneAndUpdate`
  `{_id, $or:[{status:"failed"}, {status:"ingested", updatedAt:{$lt: now-5min}}]}` → `$inc attempt`,
  reset fields, `$unset reason, source` → if matched schedule → 202; else read record → 200 with its status.
- Worker: YouTube oEmbed first, then LRCLIB (sequential, L3). Result written with filter
  `{_id, attempt, status:"ingested"}`. Mapping: LRCLIB 404 / `syncedLyrics` null / zero parsed lines →
  `lyricsNotFound`; LRCLIB timeout, network, 5xx, unparseable body → `lyricsUnavailable`; oEmbed
  401/403/404, timeout, network, 5xx → `videoUnavailable`; anything else → `internalError`.
  Timeouts: 15 s per call in the API; the CLI keeps 30 s.
- Backfill scripts: none.

### 3. Contract changes
Auth on both routes, checked **before** body parsing or DB access: `Authorization: Bearer <token>`.
`SONGS_API_TOKEN` missing, empty or < 32 chars → not configured → 401 always (warn once in the log,
without the value). Every auth failure: 401 `{ "error": "unauthorized" }`.

`POST /api/songs` — `AddSongInput` (strict object):
```
youtubeUrl: string, refined with parseYouTubeId (src/lib/youtube.ts) → error on field "youtubeUrl"
lrclibId:   z.union([z.number().int().positive(), z.string().regex(/^\d+$/).transform(Number)])
title?:     z.string().trim().min(1).max(200)
artist?:    z.string().trim().min(1).max(200)
offsetMs?:  z.number().int().min(-10_000).max(10_000)   // same bounds as SaveOffsetInput
```
Responses: 202 `{ songId, status: "ingested" }` (new attempt); 200 `{ songId, status }` (already
present, nothing written); 422 `{ error: "invalidInput", fields: string[] }` (field names only, no
values; non-JSON body → `fields: ["body"]`); 500 `{ error: "serverError" }`.

`GET /api/songs/[id]` → 200 `SongStatusAnswer { songId, status, lineCount?, reason? }`;
404 `{ error: "notFound" }` for an unknown or malformed id (only with a valid token).

The route handlers stay thin: parse → service → `Response.json`. `POST` passes `after` as `schedule`
so tests inject an immediate scheduler. Do not export `runtime`; `maxDuration` only if
backend-dev confirms it is allowed with Cache Components in 16.5 (not needed on localhost).
No Server Actions added.

### 4. Storage impact
- Pending record: English lines + times + provenance ≈ 5-15 KB; after publish `source` is unset →
  ≈ 0.3 KB per song for good. Failed record ≈ 0.3 KB.
- Published song: 13-33 KB as today. Ten songs in flight < 0.2 MB. Negligible against 512 MB.
- No binaries, no raw LRCLIB/oEmbed payloads in MongoDB (only parsed lines and the same provenance S-011 stores).

### 5. Task list
| # | Owner | Task | Depends on | Done when |
|---|-------|------|------------|-----------|
| T1 | `qa-engineer` | Synthetic fixtures (`tests/fixtures/songs/`: oEmbed JSON, LRCLIB JSON with **invented** lyrics, never real ones) and failing AC-named tests from §6. For AC11 capture a golden `source.json` from the **current** `song-ingest` logic on those fixtures (scratch harness, not committed) before any refactor. | Gate 2 | Tests exist and fail for the right reason; golden committed; no real lyrics in git |
| T2 | `backend-dev` | Extraction with parity: `src/schemas/songs.ts` (`SongSource`), `src/server/domain/lrc.ts`, `services/songs.ts` → `services/songs/index.ts`, `services/songs/sources.ts` (`fetchSongSource`, injected `fetch`), CLI `song-ingest` uses it. LRCLIB calls go through one process-wide serial queue in `sources.ts` (one request at a time, honor `Retry-After`: on 429/503 return `lyricsUnavailable`, no retry loop) — licensing A1/A2. No behavior change. | T1 | AC11 golden test green; all existing tests green; `pnpm content song-ingest` output unchanged |
| T3 | `backend-dev` | `song_ingestions` collection + repository, `songExists`, `api-token.ts`, `ingestion.ts`, both route handlers, `.env.example` entry, `docs/architecture.md` update (endpoints, collection, songs no longer pipeline-only). | T2 | AC1-AC9, AC12 tests green; typecheck/lint green |
| T4 | `content-engineer` | `scripts/content/lib/songs.ts` (`buildSong` moved, overrides honoured, `pullSong`), CLI `song-pull`, `song-publish` → `markIngestionPublished`; document the API → pull → translate → check → publish procedure in `docs/architecture.md` (content scripts section). | T3 (needs the repository) | AC10 tests green; existing `song-check`/`song-publish` behave as before for file-only songs |
| T5 | `qa-engineer` | Full `pnpm typecheck && pnpm lint && pnpm test && pnpm e2e`; log-privacy check; fill `## Test map` and `## QA`. Optional live smoke (owner's token, one real song on `localhost`), never in CI. | T3, T4 | DoD checks pass; Test map complete |
| — | `licensing-guardian` | Verdict in `## Licensing` (running in parallel; L3/Y3 re-confirmation). | — | Verdict recorded before `/review-story` closes |

Parallelism: T3 and T4 can overlap only after T3's `repositories/song-ingestions.ts` lands (T4 calls
`markIngestionPublished` / `findPendingSource`); their edit surfaces are otherwise disjoint
(`src/server/**`, `src/app/api/**` vs `scripts/content/**`). `docs/architecture.md` is shared: T3 owns
it, T4 hands its paragraph to T3 or edits after T3. `translation-engineer`, `alignment-engineer`,
`frontend-dev` have no task.

### 6. Test strategy
Integration tests use `mongodb-memory-server`, an injected fake `fetch` (no network), and an
immediate scheduler; route handlers are called directly with a `Request` and `vi.mock("next/server")`
making `after` run and be awaited.

| AC | Level | Location | What it proves |
|----|-------|----------|----------------|
| AC1 | integration | `tests/integration/songs-api.test.ts` | 202 + id; then `pendingTranslation`, lines with times, video title, provenance, no `textEs` |
| AC2 | unit + integration | `tests/unit/songs-api-input.test.ts`, `songs-api.test.ts` | overrides kept, offset 1500; ±10 001 → 422, nothing stored |
| AC3 | integration | `songs-api.test.ts` | status shape for each state; `failed` has reason and no lyric text |
| AC4 | unit + integration | `tests/unit/api-token.test.ts`, `songs-api.test.ts` | missing/wrong/short/unset token → 401 on both routes, same body for existing and unknown id, nothing stored, fetch not called |
| AC5 | unit + integration | `songs-api-input.test.ts`, `songs-api.test.ts` | other host, playlist, text, non-numeric/missing id → 422 naming the field; fake fetch never called; collection empty |
| AC6 | integration | `songs-api.test.ts` | second POST and `Promise.all` of two POSTs → one record, existing id/status, offset/title/lines unchanged; published fixture song → 200 `published` |
| AC7 | integration | `songs-api.test.ts` | LRCLIB 404 / null synced → `lyricsNotFound`; timeout/500 → `lyricsUnavailable`; retry after `failed` → new attempt; stale `ingested` → `interrupted` and retryable; stale worker cannot overwrite a newer attempt |
| AC8 | integration | `songs-api.test.ts` | oEmbed 401/404 → `videoUnavailable` |
| AC9 | e2e + integration | `tests/e2e/songs.spec.ts` (seed pending + failed records in `tests/e2e/server.ts`), `tests/integration/songs.test.ts` | not in sidebar, home or Canciones; `/songs/<id>` not found; fixture song still listed |
| AC10 | integration | `tests/integration/song-publish.test.ts` | pull → valid translation → publish: song in `songs` with overrides and offset, ingestion `published`, `source` unset; bad translation → refused with reasons, stays `pendingTranslation` |
| AC11 | integration | `tests/integration/song-ingest-parity.test.ts` | golden `source.json` (pre-refactor) = script output = API record (lines, times, title, provenance; `fetchedAt` frozen with fake timers) |
| AC12 | integration + unit | `songs-api.test.ts` (console spies over every scenario), `tests/unit/repo-hygiene.test.ts` | no fixture lyric text, Spanish or token in any response or log; `.env.example` has `SONGS_API_TOKEN=` with no value |

### 7. Risks & mitigations
- **`after()` work lost** (process restart, dev reload): attempt number + 5-minute stale rule → `interrupted`, retryable.
- **Lyrics leaking through error logs** (a Zod error on the LRCLIB body contains the lyrics): map every failure to a reason code; never log error objects from `sources.ts`; AC12 spies.
- **Real lyrics committed as fixtures**: invented lyrics only; code-reviewer checks `tests/fixtures/songs/`.
- **`next dev` listens on all interfaces**, so the LAN can reach the API: the token protects it; recommend `next dev -H localhost` in the procedure; S-018 decides exposure.
- **Token handling by the owner**: send it as `-H "Authorization: Bearer $SONGS_API_TOKEN"` from the env, never typed inline into history; rotate by changing `.env.local`.
- **Two-write publish** (`songs` then `song_ingestions`): status precedence makes `songs` win; `markIngestionPublished` is idempotent.
- **Refactor regressions in the CLI** (moving `parseLrc`, `buildSong`, services dir): golden test written before the move; existing tests unchanged.
- **Cache Components surprises in Route Handlers**: handlers read `request.headers`, so they are dynamic; backend-dev reads `guides/migrating-to-cache-components.md#route-handlers-get` before writing.
- **Hosting later (S-018)**: function max duration and `waitUntil` support must be rechecked there (ADR-0010 Consequences).

### 8. Needs licensing review?
**Yes.** The API triggers LRCLIB and YouTube oEmbed fetches remotely: `licensing-guardian` re-confirms
S-011 L3 (one request at a time, descriptive user agent; the same agent string is reused) and Y3
(only video id and title stored from YouTube; `channelTitle` is also stored today, as in S-011).
Verdict goes in `## Licensing` (in progress in parallel).

### Gate 2 decisions for the owner
1. Accept ADR-0010: separate `song_ingestions` collection (instead of a status field on `songs`) and `after()` for the work.
2. Re-sending an existing non-failed song answers **200** with its id and status (not 409, not 202).
3. Parameters: stale `ingested` after **5 minutes**; token at least **32 characters**.
4. LRCLIB serial queue in `sources.ts` to meet licensing A1/A2 (added by orchestrator after cross-checking `## Licensing`).

**Owner decision (2026-12-19):** plan approved with decisions 1-4; ADR-0010 accepted.

## Licensing

Verdict by `licensing-guardian`, 2026-12-19. Terms checked that day. Builds on the S-011 verdict (2026-12-17) and keeps all its conditions (Y1–Y8, L1–L5). No new content source is added: the API fetches from the same two sources the scripts use. Only what starts the fetch changes (an authenticated request instead of a local command).

| Item | Source | Terms link (checked 2026-12-19) | Conditions | Private v1 | Public release |
| ---- | ------ | ------------------------------- | ---------- | ---------- | -------------- |
| Synced lyrics, fetched by `lrclibId` on API request | LRCLIB `GET /api/get/{id}` (no terms, no data licence; lyrics © their authors and publishers) | https://lrclib.net/docs.md | A1–A4, A7, L1–L5 | OK-personal-only | BLOCKED without a licensed lyrics provider or publisher permission (unchanged from S-011) |
| Video title and id, read on API request | YouTube oEmbed | https://developers.google.com/youtube/terms/developer-policies (III.E) | A5, Y3 | OK | OK if refreshed or deleted every 30 days (III.E.4), after a new terms review |
| Video playback of an API-added song | YouTube IFrame Player API | https://developers.google.com/youtube/terms/developer-policies (III.A, III.E.1) | Y1–Y8; nothing changes in the player | OK | OK if Y1–Y8 hold, plus a link to the YouTube Terms and a privacy policy the user accepts (III.A.1–2) |
| Spanish translation of an API-added song | Claude in session (derivative work) | — (S-011 verdict) | L5 label; same faithful-mirror rules | OK-personal-only | NEEDS-PERMISSION from each publisher (unchanged) |
| The ingestion endpoint and status endpoint | This app | — | A6, A7 | OK on localhost with the token | Real user auth (S-018) before any network access |

Conditions the implementation must keep:

- **A1 One request at a time to LRCLIB.** Ingestion from the API and from the scripts share one fetch path. Two add-song requests arriving together never send two LRCLIB calls at once (queue them or refuse the second). No retries in a loop.
- **A2 Honor `Retry-After`.** LRCLIB states clients "must" honor `Retry-After` and may be banned otherwise. On 429 or 503, do not retry before that time; the song ends `failed` with `lyricsUnavailable` and the owner retries later (AC7).
- **A3 Descriptive User-Agent** on every LRCLIB request: app name, version and the project's homepage (the repository URL), for example `bible-melody/<version> (+<repository URL>)`. Never a personal email or name. Same header as the scripts (AC11).
- **A4 Only the lyrics the owner asked for.** One `GET /api/get/{id}` per accepted request; no bulk search, crawling or prefetching (search is S-036 and gets its own check).
- **A5 From YouTube store only the video id and title** (Y3), with `fetched_at`. No thumbnails, channel data dumps, raw oEmbed responses, audio or video. The 30-day refresh is not required while the app is private, but is a public-release condition.
- **A6 The token is private.** Read from the environment only; `.env.example` holds the name with no value; never in git, logs, responses, error messages or the URL query string (send it in a header). Compare it in constant time. If it is not set, the API refuses everything (AC4).
- **A7 Lyrics never leave the private database through this API.** Responses, logs and error reasons carry ids, status, counts and reason codes only (AC3, AC12). Lyrics still go only to MongoDB and gitignored files with provenance (`source: lrclib`, `lrclibId`, `fetched_at`), never to fixtures or screenshots (L1–L2). Tests use invented lyric text.
- **A8 App stays private.** The token protects the endpoints but is not user auth. Until S-018 ships, the app runs on localhost only; the endpoints must not be exposed to the internet (no tunnels, no public deploy).
- **Attribution (unchanged, frontend already renders it):** under the player «Video: «título» — canal · YouTube», linked to the video; on the song page «Letra sincronizada: LRCLIB (lrclib.net). Letra © sus autores y editores; uso personal de estudio.» and «Traducción de estudio generada automáticamente (no oficial).»

Blockers for a public release (unchanged): licensed lyrics, permission for translations, real auth, YouTube Terms link and a privacy policy, 30-day refresh of stored YouTube data. No permission email is needed for this story.

### Implementation check — 2026-12-19 (licensing-guardian)
Verdict: **CHANGES_REQUESTED** (A2, A3). Terms re-read: https://lrclib.net/docs.md (checked 2026-12-19): User-Agent must carry "your application's name, version, and a link to its homepage or project page, or an email address"; clients "must honor `Retry-After`" (wait at least that long, add jitter; ignoring it "may result in a temporary ban").

| Cond. | Result | Evidence |
| ----- | ------ | -------- |
| A1 serial LRCLIB | PASS | `src/server/services/songs/sources.ts:28-35,62` process-wide queue, survives failures; CLI shares `fetchSongSource` |
| A2 Retry-After | CHANGES_REQUESTED | `sources.ts:68-70` fails on 429/503 without retry, but the `Retry-After` deadline is not kept: a new POST or `song-ingest` inside the window calls LRCLIB again. Keep a process-wide not-before time (Retry-After + up to 30% jitter; short default on 503 without header) in the queue and return `lyricsUnavailable` without a call until then; add a test-reset export and a test (second call in window = 0 LRCLIB calls). `docs/architecture.md:48` overstates current behavior |
| A3 User-Agent | CHANGES_REQUESTED | `sources.ts:8` `bible-melody/0.1 (open-source learning app)` has no homepage link or email, which LRCLIB requires. Owner supplies a repository/project URL → `bible-melody/0.1 (+<URL>)`; never a personal email/name; extend test `tests/unit/song-sources.test.ts:100` |
| A4 one GET /api/get/{id} | PASS | `sources.ts:61`; dedupe/restart `ingestion.ts:51-59` |
| A5 YouTube fields | PASS | `sources.ts:83-88`: id, url, title, channelTitle (as S-011, needed for attribution), fetchedAt |
| A6 token | PASS in code; owner action open | `src/server/auth/api-token.ts:14-27` env-only, header-only, SHA-256 + timingSafeEqual, fail closed, no value logged. `.env.example` still lacks `SONGS_API_TOKEN=` (owner) |
| A7 no lyrics out | PASS | `src/app/api/songs/route.ts:26-27,34`, `[id]/route.ts:15`, `ingestion.ts:79,84-88`, `song-ingestions.ts:6`; fixtures `tests/fixtures/songs/*` invented |
| A8 private | PASS | `package.json:7,9` bind to 127.0.0.1; no tunnel/deploy |
| Attribution | Unchanged | `src/i18n/es.ts:72` |

Private v1 and public-release verdicts of the table above are unchanged. Re-check A2 and A3 after the fixes.

### Re-check (loop 1) — 2026-12-19 (licensing-guardian)
Verdict: **PASS** (A2, A3). Terms re-read: https://lrclib.net/docs.md (checked 2026-12-19): User-Agent with "your application's name, version, and a link to its homepage" (or an email); clients "must honor `Retry-After`", "wait at least the given number of seconds", jitter "up to 30% of the delay"; ignoring it "may result in a temporary ban". Code and tests read only; no code changed by this check.

| Cond. | Result | Evidence |
| ----- | ------ | -------- |
| A2 Retry-After | PASS | `src/server/services/songs/sources.ts:30-68,95-103` (commit a6838d5): process-wide `__lrclibNotBefore` on `globalThis`, set on 429/503 to now + `Retry-After` (seconds or HTTP date) × (1 + 0–30% jitter), 60 s default when the header is missing or unusable, never moved earlier; checked inside the serial queue, so inside the window no LRCLIB call goes out and the song fails `lyricsUnavailable`; 500/404 set no deadline. Jitter only adds time, so the wait is never shorter than `Retry-After`. Tests `tests/unit/song-sources.test.ts:147-212` (zero calls in window, 138 s jitter boundary, 60 s default on 503, HTTP-date form, no deadline on 500); reset export used in `song-sources.test.ts:16` and `tests/integration/songs-api.test.ts:42`. `docs/architecture.md:48` now matches the code |
| A3 User-Agent | PASS | `sources.ts:8` `bible-melody/0.1 (+https://github.com/Santiscano/bible-melody)`, sent on the only LRCLIB request (`sources.ts:100`); name + version + project page, no email. Test `song-sources.test.ts:101-108`. The URL contains the owner's public GitHub handle, which the owner approved as the project page; it is a repository link, not a personal email or name |

Non-blocking follow-up (private v1): the deadline lives in memory per process. Each `song-ingest` CLI run is a new process and does not see a deadline set by the dev server or by an earlier CLI run. Acceptable for a single owner retrying by hand; before the public release or any batch/automated ingestion, persist the deadline (for example a gitignored file) or have the CLI print the wait time on 429/503.

Private v1 and public-release verdicts of the table above are unchanged. Licensing conditions A1–A8 are now all PASS in code; A6 owner action (`SONGS_API_TOKEN=` in `.env.example`) is not part of this re-check.

## Test map
Status updated by QA (2026-12-19) after a full run: 358/359 vitest tests pass; e2e 15 passed, 1 skipped (live). PASS = test green. Names start with the AC id.

| AC | Test (file :: describe) | Status |
|----|-------------------------|--------|
| AC1 | tests/integration/songs-api.test.ts :: S-034 AC1 ingest a song (202 + id, pendingTranslation, lines/times/title/provenance, no textEs, call order) | PASS |
| AC2 | tests/unit/songs-api-input.test.ts :: AddSongInput (AC2 cases); tests/integration/songs-api.test.ts :: AC2 optional fields | PASS |
| AC3 | tests/integration/songs-api.test.ts :: AC3 status lookup (404, published, failed + reason, no lyrics) | PASS |
| AC4 | tests/unit/api-token.test.ts :: AC4 the API token; tests/integration/songs-api.test.ts :: AC4 token required (both routes, same body existing/unknown, fail closed) | PASS |
| AC5 | tests/unit/songs-api-input.test.ts :: AC5 cases; tests/integration/songs-api.test.ts :: AC5 invalid input (422 field names, no fetch, nothing stored) | PASS |
| AC6 | tests/integration/songs-api.test.ts :: AC6 no duplicates (sequential, Promise.all, published, still ingesting) | PASS |
| AC7 | tests/integration/songs-api.test.ts :: AC7 (404/null/500/429/network/timeout, retry, stale interrupted, stale worker, serial LRCLIB); tests/unit/song-sources.test.ts :: AC7 | PASS |
| AC8 | tests/integration/songs-api.test.ts :: AC8; tests/unit/song-sources.test.ts :: AC8 | PASS |
| AC9 | tests/integration/songs-hidden.test.ts :: AC9 (RED: needs the API to create pending/failed records); tests/e2e/songs.spec.ts :: "AC9 a song waiting for its translation..." (seed in tests/e2e/server.ts) | PASS (integration); e2e PASS (`pnpm e2e`, Turbopack build, 2026-12-19) |
| AC10 | tests/integration/song-publish.test.ts :: AC10 translation in session completes the song | PASS |
| AC11 | tests/integration/song-ingest-parity.test.ts :: AC11 (script = golden, API = golden, script = API, CLI printed lines added by T5); tests/unit/song-sources.test.ts :: AC11; tests/unit/lrc-domain.test.ts :: AC11. Golden: tests/fixtures/songs/golden-source.json captured from the pre-refactor song-ingest | PASS |
| AC12 | tests/integration/songs-api.test.ts :: AC12 (console spies over every scenario); tests/unit/api-token.test.ts :: AC12; tests/unit/repo-hygiene.test.ts :: AC12 (.env.example) | PASS except repo-hygiene `.env.example` (FAIL: owner must add `SONGS_API_TOKEN=`) |
| A1-A4 (licensing) | tests/unit/song-sources.test.ts :: S-034 licensing A1-A4 (serial queue, failed call does not block queue, 429/503 no retry, User-Agent, one GET per source) | PASS |

## Handoffs
### product-owner — 2026-12-19
- Changed: story drafted from the owner's idea; first slice of three (S-034 API + `pendingTranslation`, S-035 Gemini translator, S-036 LRCLIB search).
- How to verify: read the ACs; each one names an observable answer, state or visible page.
- 2026-12-19: owner approved the story at Gate 1 (three-way split accepted; only `failed` songs are re-ingestable).
- Open issues: see Open questions.

### qa-engineer (T1) — 2026-12-19
- Changed: tests only, no production code. Fixtures with invented lyrics in tests/fixtures/songs/ (oembed, lrclib-9001, golden-source.json); helpers in tests/helpers/songs-api.ts (fake fetch with LRCLIB in-flight counter, stand-in for next/server after() that runs on drain(), request builders, console capture); tests listed in the Test map.
- Golden: captured by running the unmodified scripts/content/cli.ts `song-ingest` from a scratch cwd outside the repo (fake fetch + frozen Date preload, no network, nothing written to scripts/content/data). fetchedAt frozen at 2026-01-15T10:00:00.000Z.
- Contracts the tests assume (T2-T4 must match, or tell qa to adjust): (1) services read the global `fetch` at call time (tests use vi.stubGlobal) and `fetchSongSource(linkOrId, lrclibId, { fetch, timeoutMs })` takes it by injection; (2) `runIngestion(videoId, attempt)` is exported from services/songs/ingestion; (3) routes import `after` from "next/server" and pass it as the scheduler; GET handler gets `(request, { params: Promise<{ id }> })`; (4) status of a not-yet-finished attempt older than 5 min is read from updatedAt; the record fields are `status, reason, attempt, title, artist, offsetMs, lineCount, source, updatedAt` and collection name `song_ingestions`; (5) scripts/content/lib/songs.ts exports `ingestSongToFile(link, lrclibId, { dir, fetch })`, `pullSong(videoId, { dir })`, `buildSong(videoId, { dir })` where `dir` replaces scripts/content/data/songs (files at <dir>/<videoId>/source.json and translation.json; glossary path stays relative to cwd); (6) `markIngestionPublished(videoId)` and `findPendingSource` in repositories/song-ingestions; (7) `isAuthorized(request)` may be sync or async; (8) a 429/503/Retry-After from LRCLIB returns lyricsUnavailable after exactly one call; the serial queue must survive a failed call; (9) the LRCLIB User-Agent keeps the scripts' value (starts with "bible-melody/", no email); licensing A3 also suggests adding the repository URL, which the tests do not require.
- Not covered in T1: the e2e AC9 test needs a build (`pnpm e2e`) and was not run; its seed uses raw inserts so it already passes (regression guard). Output of the CLI line printed by song-ingest is not pinned (only source.json); T5 can add it.
- How to verify: `corepack pnpm exec vitest run` shows 17 existing files passing and the 8 new files failing on missing modules.

### backend-dev (T2) — 2026-12-19
- Changed: `src/schemas/songs.ts` (SongSource, SongIngestion, AddSongInput, SongStatusAnswer, reason codes); `src/server/domain/lrc.ts` (moved with `git mv`; `scripts/content/lib/lrc.ts` now re-exports it, so `tests/unit/songs.test.ts` is untouched); `src/server/services/songs.ts` -> `services/songs/index.ts` (same import path); new `services/songs/sources.ts` (`fetchSongSource`, `LRCLIB_USER_AGENT` constant, process-wide serial LRCLIB queue on `globalThis`, survives a failed call; any non-OK LRCLIB answer including 429/503 -> `lyricsUnavailable` after exactly one call, no retry loop); new `scripts/content/lib/songs.ts` (`ingestSongToFile`, used by `song-ingest`; prints the same `Saved <path>` and summary lines); `scripts/content/cli.ts` uses both.
- Behavior changes on the CLI, by design of the shared path: a song whose LRCLIB lyrics parse to zero lines now fails (`lyricsNotFound`) instead of writing an empty source; failure messages are now `Song not ingested: <why> (<reason>)`. Success output and `source.json` are identical (golden).
- Not done on purpose: `Retry-After` is not remembered across calls (a process-wide block would also hit later tests and songs); the song fails and the owner retries later, as licensing A2 states. User-Agent string is unchanged (`bible-melody/0.1 (open-source learning app)`); adding the repository URL (A3) is the owner's pending decision.
- How to verify: `corepack pnpm exec vitest run tests/unit/lrc-domain.test.ts tests/unit/song-sources.test.ts tests/unit/songs.test.ts`.

### backend-dev (T3) — 2026-12-19
- Changed: `src/server/db/collections.ts` (`songIngestions`), `src/server/repositories/song-ingestions.ts` (insert, atomic restart, status read with projection, running-request read, `finishAttempt` guarded by attempt + status, `findPendingSource`, `markIngestionPublished`), `src/server/repositories/songs.ts` (`songExists`, `songLineCount`), `src/server/auth/api-token.ts` (`isAuthorized`, sync, SHA-256 + `timingSafeEqual`, fail closed under 32 chars, warns once without the value), `src/server/services/songs/ingestion.ts` (`startIngestion`, `runIngestion`, `getIngestionStatus`, 5-minute stale rule), `src/app/api/songs/route.ts` (POST, `after()` as scheduler) and `src/app/api/songs/[id]/route.ts` (GET), `docs/architecture.md`.
- Indexes: none new (every query is by `_id`); `scripts/db/ensure-indexes.ts` untouched. Storage: 5-15 KB per pending song, about 0.3 KB once published or failed.
- Open: `.env.example` could not be edited by this agent (harness deny rule on `.env.*`). The owner must add the line `SONGS_API_TOKEN=` (no value); `tests/unit/repo-hygiene.test.ts` AC12 stays red until then.
- Next: T4 (`pullSong`, `buildSong` with overrides, `song-pull`, `song-publish` -> `markIngestionPublished`; `tests/integration/song-publish.test.ts` is red until then).
- How to verify: `corepack pnpm exec vitest run tests/integration/songs-api.test.ts tests/integration/songs-hidden.test.ts tests/integration/song-ingest-parity.test.ts tests/unit/api-token.test.ts tests/unit/songs-api-input.test.ts`.

### content-engineer (T4) — 2026-12-19
- Changed: `scripts/content/lib/songs.ts` now holds `songPaths(videoId, dir)`, `lineVerses`, `TranslationFile`, `Glossary`, `loadJson`, `pullSong(videoId, {dir})` (uses `findPendingSource`, refuses a song not in `pendingTranslation`, writes the usual `source.json` with resolved title/artist/offsetMs) and `buildSong(videoId, {dir})` (moved out of `cli.ts` unchanged except `title = source.title ?? lrclib.trackName`, `artist` likewise, `offsetMs = source.offsetMs ?? 0`; same validators `problemsOf`). `cli.ts`: new `song-pull <videoId>`; `song-publish` calls `markIngestionPublished` after `publishSong` (idempotent; no-op for file-only songs); duplicated schemas/helpers removed in favour of the lib. `docs/architecture.md` documents the API -> pull -> translate -> check -> publish procedure. No test changed.
- Storage: no new data written by this task; publishing drops `source` from the ingestion record.
- How to verify: `corepack pnpm exec vitest run tests/integration/song-publish.test.ts` (10 passing).
- Open: `.env.example` `SONGS_API_TOKEN=` still to be added by the owner.

### qa-engineer (T5) — 2026-12-19
- Ran in the worktree: `typecheck` PASS; `lint` PASS; `vitest run` 357 passed, 1 failed (`tests/unit/repo-hygiene.test.ts` "AC12 .env.example names SONGS_API_TOKEN with no value": owner must add `SONGS_API_TOKEN=`); e2e: see `## QA`.
- Changed: added "AC11 song-ingest prints the same two summary lines as before" to `tests/integration/song-ingest-parity.test.ts` (4 tests there now). Test map filled.
- Log privacy (AC12): the only console calls in the API code are `[songs-api] <videoId> attempt <n>: <ErrorName>`, `[songs-api] POST|GET failed: <ErrorName>`, and the token warning without its value (`ingestion.ts:79,84,88`, `route.ts:34`, `[id]/route.ts:15`, `api-token.ts:18`); none logs a message, body, line or token. The AC12 integration test spies on console across every scenario.

### orchestrator — 2026-12-19
- e2e baseline: the same 6 specs (learn:3, navigation:3/16/47, songs:31/56) fail on `main` (00a16c3) with the same `next build --webpack` workaround in a worktree whose node_modules is a junction, so they are environmental, not S-034. The S-034 AC9 e2e passes. Re-run `pnpm e2e` in a normal checkout before merge.
- Fixed a TS18046 typecheck error in the T5 parity test (typed `golden`).
- Open for owner: add `SONGS_API_TOKEN=` (no value) to `.env.example` (harness denies agent access to `.env.*`).

### Decision — CLI behavior of the shared ingest path (review finding 6)
Accepted by the review loop, 2026-12-19. `song-ingest` now goes through `fetchSongSource`, the same path as the API (AC11 asks for one fetch path). Two deliberate differences from the old CLI: (1) lyrics that parse to zero lines fail as `lyricsNotFound` instead of writing an empty `source.json`; (2) failure messages read `Song not ingested: <why> (<reason>)`. Success output and `source.json` are unchanged (golden test). AC11's "same output as before" therefore means the success output.

### backend-dev (fix loop 1) - 2026-12-19
- Review finding 2 / licensing A2: `src/server/services/songs/sources.ts` keeps a process-wide not-before deadline (`globalThis.__lrclibNotBefore`) next to the LRCLIB queue. On 429/503 it is set to now + `Retry-After` (seconds or HTTP date, 60 s default) + up to 30% jitter; inside the window the queue task returns `lyricsUnavailable` with zero LRCLIB calls. `fetchSongSource` takes an optional `random` for tests; `resetLrclibBackoffForTests()` is the test-only reset (called in `beforeEach` of `tests/unit/song-sources.test.ts` and `tests/integration/songs-api.test.ts`). `docs/architecture.md` line 48 now says exactly this. The deadline is per process and lost on restart.
- Finding 3: new `publishSongFiles(videoId, { dir })` in `scripts/content/lib/songs.ts` (build, `ensureIndexes`, `publishSong`, `markIngestionPublished`); `song-publish` in `cli.ts` and `tests/integration/song-publish.test.ts` both call it.
- Finding 4: `markIngestionPublished` only matches `pendingTranslation` or `published` records (still idempotent); new test keeps `failed` and `ingested` records untouched.
- Finding 5: `runIngestion` runs entirely inside one `try`; new `tests/unit/song-ingestion-errors.test.ts` (a DB error does not reject and logs only the error name).
- Finding 6: recorded as a decision above, no code change.
- Finding 7: `it.each` tuples in `tests/integration/songs-api.test.ts` (AC7) are now `[name, reason, override]`.
- Not touched: finding 1 / A3 (`LRCLIB_USER_AGENT` unchanged, waits for the owner's decision).
- Update (orchestrator, 2026-12-19): finding 1 / A3 fixed in 44a57a3 with the owner-approved URL `bible-melody/0.1 (+https://github.com/Santiscano/bible-melody)`; findings 8-11 of the loop-1 re-review handled (licensing re-check recorded, 404 case added, `.vitest/` ignored).

## Review
(code-reviewer, 2026-12-19) Diff `main...HEAD` (5 commits, 33 files) plus the uncommitted status edits.

**Verdict: CHANGES_REQUESTED** (one `major`; everything else is `minor`/`nit`).

Verified by the reviewer in the worktree: `pnpm typecheck` PASS, `pnpm lint` PASS, the 10 S-034 related Vitest files 151 passed / 1 failed (only `repo-hygiene` AC12 `.env.example`, the known owner item, not counted as a code defect). e2e not re-run by the reviewer; `## QA` reports 15 passed, 1 skipped (live) on a Turbopack build.

What holds (checked against the ACs, Plan and ADR-0010):
- Auth (AC4, A6): `isAuthorized` runs first in both handlers, before `request.json()`, `params` or any DB call; fails closed when the env token is unset, empty or < 32 chars; SHA-256 digests + `timingSafeEqual` (constant time whatever the length sent); header only, query string refused; the warning never prints the value. Same 401 body for existing and unknown ids.
- Dedup and retry (AC6, AC7): unique `_id` = video id; `insertOne` then an atomic `findOneAndUpdate` CAS on `failed` or stale `ingested` with `$inc attempt`; `findRunningRequest` and `finishAttempt` are both guarded by `{_id, attempt, status: "ingested"}`, so a late worker cannot overwrite a newer attempt. Concurrent POSTs give one 202 + one 200 (tested with `Promise.all`).
- `after()` (Next 16.5 docs `functions/after.md`): allowed in Route Handlers, best-effort; stale `ingested` > 5 min reads as `failed/interrupted` and is retryable. No `runtime` export (Cache Components).
- AC9 is structural: learner code never reads `song_ingestions`; integration + e2e seed prove it.
- AC12 / A7: every failure is mapped to a reason code; logs carry only video id, attempt and `error.name`; the 422 answer lists field names only; console spies cover every scenario. Fixtures in `tests/fixtures/songs/` are invented lyrics.
- A1: process-wide serial queue on `globalThis`, survives a rejected task, timeout starts inside the task. A4: one `GET /api/get/{id}` per attempt. SSRF: outbound URLs are built only from a validated 11-char id and a positive integer.
- AC10: `song-publish` writes `songs` first, then `markIngestionPublished` (status precedence makes `songs` win; idempotent; `source` unset). AC11: golden captured before the refactor; script = golden = API.
- MongoDB: every query is by `_id` (no new index needed), projections used, no binaries or raw payloads; storage impact noted.

Findings:

1. **major** — `src/server/services/songs/sources.ts:8`. Licensing condition **A3** ("must keep") is not met: the LRCLIB User-Agent is `bible-melody/0.1 (open-source learning app)`, without the project's homepage (repository URL) that A3 requires. Golden rule 7: the licensing verdict must be respected. The T2 handoff left it as a "pending owner decision", but A3 already decides it and the repository URL is not a personal email or name. Fix: `bible-melody/0.1 (+https://github.com/Santiscano/bible-melody)` (or read name/version from `package.json`), and tighten the A3 test in `tests/unit/song-sources.test.ts` to require the `+https://` homepage. If the owner does not want the URL sent, `licensing-guardian` must amend A3 in `## Licensing` before merge; the code must not silently differ from the verdict.

2. **minor** — `src/server/services/songs/sources.ts:68-70` and `docs/architecture.md:48`. A2 says "do not retry before that time". The code fails the song after one call (no retry loop, as the approved T2 task says), but it does not remember the `Retry-After` deadline, so an owner re-POST seconds later sends another LRCLIB request inside the window. The architecture doc says "`Retry-After` honoured", which overstates it. Fix (small): on 429/503 store `Date.now() + Retry-After` (seconds or HTTP date; default e.g. 60 s) next to `__lrclibQueue` and return `lyricsUnavailable` without calling LRCLIB until then; add one unit test. Or, at minimum, reword the doc line to "no retry loop; the owner retries after the `Retry-After` time".

3. **minor** — `tests/integration/song-publish.test.ts:99-100` vs `scripts/content/cli.ts:305-309`. The AC10 publish test re-implements the CLI step (`publishSong` + `markIngestionPublished`) instead of running what `song-publish` runs, so removing `markIngestionPublished` from `cli.ts` would not fail any test. Fix: move the step into `scripts/content/lib/songs.ts` (for example `publishSongFiles(videoId, { dir })` = build, `ensureIndexes`, `publishSong`, `markIngestionPublished`), call it from `cli.ts` and from the test.

4. **nit** — `src/server/repositories/song-ingestions.ts:140-146`. `markIngestionPublished` updates any status (also `failed` or an in-flight `ingested`). Harmless today because `songs` wins and `finishAttempt` is guarded, but filter `{ _id, status: { $in: ["pendingTranslation", "published"] } }` would keep the state machine honest; a file-only publish over a `failed` record would then leave it `failed` (status still reads `published` from `songs`).

5. **nit** — `src/server/services/songs/ingestion.ts:64`. `findRunningRequest` is outside the `try`, so a DB error rejects the `after()` callback and Next logs the full error object, unlike the name-only policy elsewhere. No lyrics are in that query, so not a leak; wrap the whole body for consistency.

6. **nit** — `scripts/content/lib/songs.ts:289` (CLI behavior). `song-ingest` failure messages changed and zero-line lyrics now fail as `lyricsNotFound`; success output is identical (pinned). AC11 says "same output as before"; record this accepted deviation under a `## Decisions` note (it is only in the T2 handoff now).

7. **nit** — `tests/integration/songs-api.test.ts:341`. The `it.each` title `"AC7 %s ends failed/%s ..."` prints the override object as the second `%s` (`failed/{ lrclib: [Function] }`). Reorder the tuple to `[name, reason, override]` so the second `%s` is the reason.


Not counted (known owner item): `.env.example` lacks `SONGS_API_TOKEN=`; `repo-hygiene` AC12 stays red until the owner adds it.

Re-review scope after fixes: finding 1 (and 2/3 if taken); no full re-review needed.

### Re-review (loop 1) — 2026-12-19
(code-reviewer) Scope: `git diff dfdf5ce..HEAD` (a6838d5 findings 2-7, 44a57a3 finding 1) plus the code it touches.

**Verdict: APPROVE.**

Verified in the worktree: `corepack pnpm typecheck` PASS; `corepack pnpm lint` PASS; `corepack pnpm test` 365 passed / 1 failed (27 files). The only failure is `repo-hygiene` "AC12 .env.example names SONGS_API_TOKEN with no value", the known owner action. e2e not re-run (no UI or route change in this loop).

Findings 1-7:
1. RESOLVED. `sources.ts:8` is `bible-melody/0.1 (+https://github.com/Santiscano/bible-melody)` (name, version, project page, no email or personal name; owner-approved). It is the only User-Agent in `src/` and `scripts/`, so CLI and API send the same header (AC11). The A3 test now requires the `(+https://github.com/Santiscano/bible-melody)` link.
2. RESOLVED. Process-wide `__lrclibNotBefore` on `globalThis` next to the queue. It is set on 429/503 to `Retry-After` (seconds or HTTP date, 60 s default when the header is missing or unusable) plus up to 30% jitter, and it never moves earlier. The check runs inside the serial task, so a queued call also sees a deadline set by the call ahead of it. Five unit tests cover the window, the jitter edge (137 s blocked, 139 s allowed), the 503 default, the HTTP date and no deadline after a 500. `docs/architecture.md:48` now describes this exactly, including that it is lost on restart. Test isolation: `resetLrclibBackoffForTests()` runs in `beforeEach` of both suites that can trigger a 429.
3. RESOLVED. `publishSongFiles` in `scripts/content/lib/songs.ts` (build, `ensureIndexes`, `publishSong`, `markIngestionPublished`) is called by `cli.ts` `song-publish` and by the AC10 tests, so removing the mark step now fails AC10.
4. RESOLVED. `markIngestionPublished` filters `status: { $in: ["pendingTranslation", "published"] }`. It is still idempotent, and a new test proves that `failed` and `ingested` records are left alone. Status precedence (`songs` wins) keeps the answer `published` for a file-only publish.
5. RESOLVED. `runIngestion` is wrapped in one outer `try` that logs only `error.name`. The new `tests/unit/song-ingestion-errors.test.ts` checks that a DB error does not reject and that the exact log line is name-only.
6. RESOLVED. The CLI deviation is recorded under "Decision — CLI behavior of the shared ingest path".
7. RESOLVED. The AC7 tuples are `[name, reason, override]`.

New (none block):
8. **minor** (process, not code). `## Licensing` "Implementation check" still reads CHANGES_REQUESTED (A2, A3) and asks for a re-check. Fix: `licensing-guardian` records the A2/A3 re-check against `sources.ts` before the PR (DoD: licensing verdict recorded).
9. **nit**. The backend-dev fix-loop-1 handoff says "Not touched: finding 1 / A3". That is stale after 44a57a3. Fix: add one line saying A3 was fixed in 44a57a3 with the owner-approved URL.
10. **nit**. `tests/unit/song-sources.test.ts` "A2 other failures (500, 404) set no deadline" only exercises a 500. Fix: add a 404 case, or rename the test to "(500)".
11. **nit**. An untracked `.vitest/` directory appears in `git status`. Fix: add it to `.gitignore` or remove it before the PR, and never commit it.

## QA
Verdict (final QA run, 2026-12-19): **BLOCKED on one owner action; no AC failure found.** Every AC is proven by a passing test except the AC12 `.env.example` line, which an agent cannot add.
- `pnpm typecheck` PASS (no errors). `pnpm lint` PASS (no output).
- `pnpm test` 358 passed, 1 failed (26 files, 25 pass). Failing: `tests/unit/repo-hygiene.test.ts` "AC12 .env.example names SONGS_API_TOKEN with no value". Fix: owner adds the line `SONGS_API_TOKEN=` (no value) to `.env.example`; agents are denied `.env.*`.
- `pnpm e2e` (own node_modules, Turbopack `next build`): 15 passed, 1 skipped (`@live` audio-remote, opt-in). This includes the 6 specs that failed earlier because of the junction (learn, navigation, songs), so they were environmental, and "AC9 a song waiting for its translation is not listed and has no page". The e2e server uses mongodb-memory-server (`tests/e2e/server.ts` sets MONGODB_URI before `next start`), so Atlas is not reached.
- Live smoke with the owner's token: not run.
- To turn PASS: add `SONGS_API_TOKEN=` to `.env.example` and rerun `corepack pnpm test`.
