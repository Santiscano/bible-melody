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
- `ingest-text JHN.1` → verses with provenance (raw payload cached on disk).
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
- `GET /api/audio/[file]` — local recordings in `AUDIO_DIR` (default `.data/audio/`) served with byte ranges (200/206); a valid name with no usable local file gets a `307` redirect to the public-domain recording at `openbible.com` (ADR-0009, Amendment 1); invalid names get `404` (the only endpoint in v1)
- Planned: `GET /api/versions`, `GET /api/chapters/[id]` (verses + ES + timings + audio URL + attribution)
- `POST /api/songs` — adds a song (S-034, ADR-0010). Body `{ youtubeUrl, lrclibId, title?, artist?, offsetMs? }`, header `Authorization: Bearer <SONGS_API_TOKEN>`. Answers `202 { songId, status }` for a new attempt (title and lyrics are fetched after the response with `after()`), `200` with the existing id and status for a song that is already there (nothing written), `401` for a missing or wrong token (also when the server has no token of 32+ characters: fails closed), `422 { error, fields }` for invalid input. The song id is the YouTube video id.
- `GET /api/songs/[id]` — `{ songId, status, lineCount?, reason? }` with `status` one of `ingested`, `pendingTranslation`, `published`, `failed`; `404` for an unknown id. Never returns lyrics. A song becomes `published` only through the local pipeline: Claude writes the Spanish lines in a session, then `song-check` and `song-publish` (the owner's procedure; no translation API is called).
- Songs added by the pipeline alone (`song-ingest`, `song-translate`, `song-check`, `song-publish`) keep working. Both paths share one fetch and parse function (`fetchSongSource`, `src/server/services/songs/sources.ts`) and one LRCLIB queue: one request at a time per process, no retry loop. After a 429 or 503 the process remembers a not-before time (`Retry-After` plus up to 30% jitter, 60 s when a 503 has no header) and makes no LRCLIB call until then: the song fails as `lyricsUnavailable` and the owner retries later (LRCLIB terms). The memory is per process and lost on restart. The app is private: the token is not user auth, so the API stays on `localhost` until S-018.
- `GET /api/review/queue`, `GET /api/stats`
Server Actions: `mineVerse`, `mineLyricLine`, `deleteCard`, `gradeCard(cardId, rating, hintUsed)`, `saveSongOffset` (built, S-011), `fixTranslation`.
Auth v1: single user (owner); all mutating actions require a session (simple auth before any public deploy — S-018). Documents keep `userId` for future multi-user.

### UI (`src/app/`)
- Layout — sidebar with reviews, Bible books and songs; a menu button opens it under 1024 px.
- `/` — pending reviews and books. `/bible/[version]/[book]` — chapters of a book.
- `/read/[version]/[chapter]` — synchronized reader (Language Reactor-like).
- `/songs/[id]` — YouTube embed (always visible, at least 200×200) + synced EN/ES lyric lines + lyric offset. Songs are listed in the sidebar and on `/`. YouTube refuses embeds on pages opened by IP address, so the app is opened as `localhost`.
- `/review` — review session (stage-aware card UI).
- `/stats` — progress.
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
pending song, about 0.3 KB once published or failed.

## Cross-cutting
- **Provenance & attribution:** every content response includes the license's attribution text; the UI renders it.
- **Config over code:** ladder thresholds and daily limits live in `app_config`.
- **Storage budget:** stories that add content state the estimated MongoDB growth.
- **Logging:** structured JSON logs on the server (`pino`); never log secrets or full lyrics.
- **Testing:** see skill `testing-conventions`.

## Open questions (tracked as stories/ADRs)
- Whether to mirror the audio files to object storage for a public release, or keep relying on the openbible.com redirect (ADR-0009 Amendment 1, S-018). Audio already plays in a deploy without it.
- Hosting of the app and auth (S-018).
