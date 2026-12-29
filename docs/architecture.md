# Architecture

Owner: `architect` agent. Keep this document in sync with accepted ADRs (main one: ADR-0008).

## Overview

```
       ┌──────────────── local / offline (owner's machine) ────────────────┐
       │ scripts/content (TypeScript, run with tsx)                         │
Sources│ ingest ─▶ normalize ─▶ align (timings) ─▶ translate (ES) ─▶ publish │──▶ MongoDB Atlas (free)
YouVersion  raw cache on disk   whisper.cpp/ffmpeg    LLM / MT                 │    text · ES · timings
Audio prov └─────────────────────────────────────────────────────────────────┘    cards · reviews
LRCLIB                                                                            
                              ┌─────────── one Next.js app ───────────┐        Object storage / provider URL
                              │ Pages (Reader, Review, Songs, Stats)   │◀────── chapter audio (never in MongoDB)
                              │ Server Actions · Route Handlers /api   │
                              │ src/server: services → repositories    │──▶ MongoDB
                              │ src/server/domain (pure: FSRS, ladder) │
                              └────────────────────────────────────────┘
                                 YouTube IFrame player (songs, client side)
```

Key ideas:
- **Content is precomputed** by local scripts (alignment, translation) and stored. The app only serves cached data and manages learning state.
- **One Next.js app** is frontend and backend. Shared Zod schemas are the contract.
- **MongoDB free cluster budget:** text and state only; audio elsewhere.

## Components

### Content scripts (`scripts/content/`)
Idempotent commands keyed by chapter or song (`pnpm content <cmd>`):
- `ingest-text JHN.1` → verses with provenance (raw payload cached on disk). Verses the narrator reads with other words come from `recorded-text.json` (ADR-0017).
- `ingest-audio JHN.1` → recording saved in `.data/audio/` (ADR-0009).
- `align JHN.1` → verse timings (provider timings if available, else forced alignment).
- `translation.json` → mirror translations + phrase pairs, `reviewed=false`; written by `translate` (Claude API, structured output, one retry for verses that break a rule), checked by `check`.
- `book <CODE> [from-to]` → every step per chapter, skipping finished ones; report in `scripts/content/data/reports/`.
- `song-ingest <youtube link> <lrclib id>` → `source.json`: video title + LRCLIB synced lines with provenance (gitignored). `song-translate`, `song-check` and `song-publish <video id>` follow (S-011).
- `song-pull <video id>` (S-034) → writes the same `source.json` from the `song_ingestions` record of a song added through `POST /api/songs` (status `pendingTranslation`; refuses any other song). It keeps the request's `title`, `artist` and `offsetMs`, which `song-check` / `song-publish` then use (LRCLIB names and offset 0 when absent, as for file-only songs). Procedure for an API song: `POST /api/songs` → wait for `pendingTranslation` (`GET /api/songs/[id]`) → `song-pull <id>` → Claude writes `translation.json` in the session → `song-check <id>` → `song-publish <id>`. `song-publish` upserts into `songs` and marks the ingestion `published` (idempotent; the lines leave `song_ingestions`).
- `publish` → `bulkWrite` upsert into MongoDB; report of low-confidence timings / unreviewed translations.
- `scripts/db/ensure-indexes.ts`, `scripts/db/backup.ts`.

### Server (`src/server/`, `src/app/api/`)
Route Handlers (Node runtime):
- `GET /api/audio/[file]` — local recordings in `AUDIO_DIR` (default `.data/audio/`) served with byte ranges (200/206); a valid name with no usable local file gets a `307` redirect to the public-domain recording at `openbible.com` (ADR-0009, Amendment 1); invalid names get `404` ; needs a session (`401` without one, S-018)
- Planned: `GET /api/versions`, `GET /api/chapters/[id]` (verses + ES + timings + audio URL + attribution)
- `POST /api/songs` — adds a song (S-034, ADR-0010). Body `{ youtubeUrl, lrclibId?, title?, artist?, offsetMs? }` (without `lrclibId`, `title` and `artist` are required and the lyrics are found with one LRCLIB search, S-036; several possible entries end as `failed / lyricsAmbiguous` with `candidateIds`), header `Authorization: Bearer <SONGS_API_TOKEN>`. Answers `202 { songId, status }` for a new attempt (title and lyrics are fetched after the response with `after()`), `200` with the existing id and status for a song that is already there (nothing written), `401` for a missing or wrong token (also when the server has no token of 32+ characters: fails closed), `422 { error, fields }` for invalid input. The song id is the YouTube video id.
- `GET /api/songs/[id]` — `{ songId, status, lineCount?, reason?, translating?, retryAfter? }` with `status` one of `ingested`, `pendingTranslation`, `published`, `failed`; `404` for an unknown id. Never returns lyrics or Spanish. For a waiting song `reason` is the last automatic attempt's code (`translationInvalid`, `translatorQuotaExceeded`, `translatorUnavailable`, `translatorDailyCapReached`, `translationInterrupted`), `translating: true` means an attempt is running, and `retryAfter` (ISO) appears only with the quota and daily-cap reasons. With no key and no attempt the answer is S-034's.
- `POST /api/songs/[id]/translation` (S-035, ADR-0011) — owner-triggered later attempt of the automatic translation, same bearer token (checked first: `401`). `404 { error: "notFound" }` for an unknown id, `409 { error: "translatorNotConfigured" }` when `GEMINI_LYRICS_OPT_IN` is not exactly `yes`, `GEMINI_API_KEY` is missing or empty, or the cap is 0 (nothing leaves the server), `202 { songId, status, translating: true }` when the attempt was claimed (the work runs in `after()`), `200` with the status answer when nothing starts: published, already running, or the not-before / daily cap window is active (the answer carries the reason and `retryAfter`). No browser trigger.
- **Automatic translation (S-035, ADR-0011).** Right after ingestion reaches `pendingTranslation`, the same `after()` job runs `runAutoTranslation` (`src/server/services/songs/auto-translation.ts`): with no opt-in (`GEMINI_LYRICS_OPT_IN=yes`, exact and case-sensitive; the owner sets it only after recording the licensing decision in the story), no key or a cap of 0 it returns before any write or request; otherwise it claims the attempt in `song_ingestions.translation` (attempt number, `running` stale after 10 minutes, atomic), sends the song's unique English lines (local indexes, no title, artist or ids) to Gemini free tier through `generateContent` (`gemini.ts`, prompt `songs-v1`), runs the shared checks (`translateVerses`, `assembleSong`: same rules as `song-check` plus `repeat-mismatch`), and publishes with `publishSong(song, { insertOnly: true })` + `markIngestionPublished` (a song published in a session first is never overwritten). Any failure leaves the song `pendingTranslation` with a reason code and the in-session procedure unchanged. `translator-gate.ts` bounds free-tier use: one call at a time at least 6 s apart (per process), a global not-before after a Google 429/503 only (never after our own daily-cap refusal) and a daily cap (`GEMINI_DAILY_CALL_CAP`, default 20 per Pacific-time day) both kept in `translator_usage`; no retry loop. Logs: `[songs-translate] <id> attempt <n>: <reason or error name>` only. Stored lines record `translation.producer` (`session` | `gemini`), the model, `promptVersion` and `translatedAt`.
- Songs added by the pipeline alone (`song-ingest`, `song-translate`, `song-check`, `song-publish`) keep working. Both paths share one fetch and parse function (`fetchSongSource`, `src/server/services/songs/sources.ts`) and one LRCLIB queue: one request at a time per process, no retry loop. After a 429 or 503 the process remembers a not-before time (`Retry-After` plus up to 30% jitter, 60 s when a 503 has no header) and makes no LRCLIB call until then: the song fails as `lyricsUnavailable` and the owner retries later (LRCLIB terms). The not-before time is also kept in `rate_limits` (S-037, ADR-0012), so the dev server and every `song-ingest` run share it: effective wait = the later of the process memory and the stored time, raised with `$max` (never earlier); an unreadable record means no extra wait (logged without lyrics) and `song-ingest` prints the time left. The one-request-at-a-time queue stays per process. The songs handlers accept only this bearer token (S-018 Gate 2: sessions are not accepted there); the rest of the app needs a session (see Auth).
- `GET /api/review/queue`, `GET /api/stats`
Server Actions: `mineVerse`, `mineLyricLine`, `deleteCard`, `gradeCard(cardId, rating, hintUsed)`, `saveSongOffset` (built, S-011), `fixTranslation`.
- **Lyric cards (S-013, ADR-0015).** `mineLyricAction({ songId, lineIdx })` adds a line; `src/lib/lyric-units.ts` joins short lines and dedups choruses. `ClipPlayer` plays a card from the chapter mp3 or from the YouTube player.
- **Adding songs from the browser (S-038, ADR-0013).** Server Actions `addSongAction(prev, formData)` (`src/app/(app)/songs/new/actions.ts`; success redirects to `/songs/new/<id>`, plus `?existing=1` when the song was already there), `retrySongAction(songId)` and `retryTranslationAction(songId)` (`src/app/(app)/songs/new/[id]/actions.ts`). They call the same services as the route handlers (`startIngestion`, `getIngestionStatus`, `requestTranslation`) through `src/server/services/songs/browser.ts`; the API token is never read on this path and the route handlers are unchanged. Every action first checks `getSongsAddAccess()` (`src/server/auth/songs-add-gate.ts`, S-018, ADR-0014): only a signed-in user whose current stored role is `admin` passes; otherwise `{ ok: false, code: "unauthenticated" | "forbidden" }` comes back before parsing, reading, writing or calling out. The ADR-0013 env flag no longer exists. The form takes an LRCLIB id or an `lrclib.net/api/get/<id>` link (`parseLrclibId`, local parsing) and validates through the same `AddSongInput`. `getSongProgress(id)` turns the status answer into one step (`notFound`, `fetching`, `translating`, `waiting`, `failed`, `published`) with ids and codes only, never a title, lyric or provider text. Retry of a song restarts a `failed` record or an interrupted one (stale `ingested`, same `STALE_AFTER_MS` rule) with the request stored for it (`findRetryRequest`, `_id` lookup). No new collection, field or index. Pages: `/songs/new` (form) and `/songs/new/[id]` (progress).
- **Pasted lyrics (S-046, ADR-0018).** For songs LRCLIB does not have, `/songs/new/paste` lets an admin paste the English lyrics, declare their origin and tap when each line starts. Server Actions `checkPastedSongAction` (validates and looks for a duplicate; stores nothing) and `savePastedSongAction` (`src/app/(app)/songs/new/paste/actions.ts`, service `src/server/services/songs/pasted.ts`). Saving checks access, input, duplicate and video (oEmbed), then writes the `song_ingestions` record once, already `pendingTranslation`; a refused save stores nothing. Translation and publication are the existing ones. A song source has exactly one of `lrclib` or `pasted`; `songs.lyrics` and `cards.snapshot.lyrics` accept `{ source: "pasted", origin, fetchedAt, license }`, with origin `officialSite` (URL required, never fetched), `booklet` or `byEar`. Limits: 200 lines, 200 characters per line, 10,000 in total. The bearer-token API does not accept pasted lyrics. `logging.serverFunctions` is off in `next.config.ts`, because `next dev` would print the lyrics.
### Auth (S-018, ADR-0014)
Own email + password login, no dependency. Collections: `users` (`email` unique and case-insensitive through a collated index, `passwordHash` `scrypt$17$8$1$salt$hash`, `role` `admin` | `user` enforced by a `$jsonSchema` validator, `createdAt`), `sessions` (`_id` = sha256 of the cookie token, `userId`, `expiresAt` with a TTL index), `login_attempts` (`_id` = `email:<sha256>` | `ip:<sha256>`, `count`, `resetAt` with a TTL index). About 0.25 KB per user; sessions and attempts clean themselves. Created by `pnpm db:indexes`.
- **Cookie** `bm_session`: 32 random bytes base64url, `httpOnly`, `sameSite: lax`, `path: /`, `secure` when `x-forwarded-proto` is `https`, expiry 30 days absolute. Logout deletes the session row and the cookie (`logoutAction`, a form action; no GET route).
- **One resolver** (`src/server/auth/session.ts`): `resolveSession` reads the session and the user on every call so the current role decides (never inside `use cache`). `requirePageUser()` (pages: redirect to `/login`), `requireActionUser(role?)` (actions: `{ ok: false, code: "unauthenticated" | "forbidden" }`) and `requireRequestUser(request)` (handlers: `401 { error: "unauthorized" }`). `src/proxy.ts` is only an optimistic cookie-shape redirect (`/login?next=`); `/api/songs*` and Server Action POSTs pass through to their own checks.
- **Login** (`loginAction` -> `src/server/auth/login.ts`): one generic failure for bad input, unknown email and wrong password, one scrypt run in every case (`DUMMY_HASH`); 5 failures per email and 20 per client address (first `x-forwarded-for`) per 15 minutes, stored in `login_attempts`. The return path goes through `safeReturnPath` (same-origin relative paths only).
- **First admin**: `pnpm auth:create-admin --email <e>` (password prompted without echo, or one line on stdin with `--password-stdin`; 8 to 128 characters; `--update` replaces password and role and revokes sessions). No page or action can create a user.
- Learning data stays on `OWNER_ID` (no per-user split in this story).

### UI (`src/app/`)
- Layout — sidebar with reviews, Bible books grouped by testament in the order of the Bible (S-041) and songs grouped by artist (S-040), both as collapsible groups; a menu button opens it under 1024 px.
- `/` — pending reviews and books. `/bible/[version]/[book]` — chapters of a book.
- `/read/[version]/[chapter]` — synchronized reader (Language Reactor-like).
- `/songs/[id]` — YouTube embed (always visible, at least 200×200) + synced EN/ES lyric lines + lyric offset. Songs are listed in the sidebar and on `/`. YouTube refuses embeds on pages opened by IP address, so the app is opened as `localhost`.
- `/songs/new/paste` — paste lyrics and tap to sync (S-046, admins only). Pure tap rules in `src/lib/tap-sync.ts`; `T` marks a line, Space plays and pauses; unsaved work is guarded by `src/lib/use-unsaved-warning.ts`.
- `/read/[version]/[chapter]/edit`, `/songs/[id]/edit` — corrections, admin only (S-015, S-016). They survive a new publication (ADR-0016).
- `/review` — review session (stage-aware card UI).
- `/listen` — listening drill without grading (S-010). `/progress` — cards per stage, streak and minutes listened (S-017).
- Audio sync driven by `HTMLAudioElement.currentTime` (Bible) or `YT.Player.getCurrentTime()` (songs) sampled with `requestAnimationFrame`.

## Data model
Defined in ADR-0008 (collections `versions`, `chapters` with embedded verses, `songs` with embedded lines,
`cards` with embedded SRS state and content snapshot, `review_logs`, `app_config`). Zod schemas in
`src/schemas/` are the source of truth; this section must match them. The `songs` row in ADR-0008 is
the first sketch: the built shape (`channelTitle`, `lyrics{…}`, `video{…}`, translation provenance on
each line, S-011) is `Song` in `src/schemas/content.ts`.

Songs that are not published yet live in `song_ingestions` (`SongIngestion` in `src/schemas/songs.ts`, S-034):
`_id` is the YouTube video id, with `status`, `attempt`, `reason` on failure and, only while `pendingTranslation`,
the English lines with times (`source`). It is read by the API and the scripts only, never by a learner page, so a
song is invisible until it is published into `songs`. No new index: every query is by `_id`. About 5-15 KB per
pending song, about 0.3 KB once published or failed. After an automatic translation attempt the record also holds
`translation { state: running|failed, attempt, reason?, startedAt, updatedAt }` (about 0.15 KB, removed on publish;
never any Gemini text).

`translator_usage` (S-035): `_id`-only documents `gemini:day:<Pacific date>` `{ calls }` and `gemini:notBefore`
`{ until }`; about 60 B per day, no TTL, no new index.

`rate_limits` (S-037): one document `{ _id: "lrclib:notBefore", until }` (about 60 B, only the time, no lyrics), looked up by `_id`, no new index.

`listening_days` (S-017): one document per user and day, `{ _id: "<user>:<YYYY-MM-DD>", userId, day, ms }` (about 80 B,
under 30 KB per year), read by `_id` range, no new index. Pages send the time sound was playing about every half minute.

## Cross-cutting
- **Provenance & attribution:** every content response includes the license's attribution text; the UI renders it.
- **Config over code:** ladder thresholds and daily limits live in `app_config`.
- **Storage budget:** stories that add content state the estimated MongoDB growth.
- **Logging:** structured JSON logs on the server (`pino`); never log secrets or full lyrics.
- **Testing:** see skill `testing-conventions`.

## Open questions (tracked as stories/ADRs)
- Whether to mirror the audio files to object storage for a public release, or keep relying on the openbible.com redirect (ADR-0009 Amendment 1, S-018). Audio already plays in a deploy without it.
- Hosting of the app (separate story; the cookie becomes `secure` over HTTPS and the trusted proxy headers need pinning there).
