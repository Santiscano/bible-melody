# ADR-0008: Single Next.js full-stack app + MongoDB Atlas free cluster

- **Status:** Accepted
- **Date:** 2026-12-17
- **Deciders:** Owner
- **Supersedes:** ADR-0002

## Context
The owner wants the whole product built **only with Next.js** (frontend and backend) and the
database on **MongoDB**, to use the Atlas free cluster. Personal, free, single-user app.

Atlas free cluster limits that shape the design (verify at https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/):
- 512 MB storage, no auto-expand.
- ~100 operations per second; 32 MB in-memory sort limit.
- Limited data transfer per rolling 7-day period.
- Idle free clusters may be deactivated per Atlas Terms of Service.

## Options considered
- **A — Next.js + Python API + PostgreSQL (ADR-0002).** Best ML tooling; two runtimes; owner no longer wants it.
- **B — Single Next.js app (Route Handlers + Server Actions) + MongoDB Atlas free.** One language, one deploy, free DB; forced alignment must be done without Python.
- **C — B + Mongoose ODM.** Familiar; heavier, duplicates validation already done with Zod.

## Decision
**Option B**, with the official `mongodb` driver and **Zod** as the single schema source.

### Backend in Next.js
- HTTP endpoints: Route Handlers in `src/app/api/**/route.ts` (`export const runtime = "nodejs"`).
- UI mutations: Server Actions calling `src/server/services/*`.
- Pure domain logic (scheduler, ladder, sync math) in `src/server/domain/` — no I/O, fully unit-tested.
- One cached `MongoClient` per process (global singleton in dev to survive HMR).

### Data model (document-oriented)
Read pattern is "one chapter at a time", so verses are **embedded** in chapter documents.
| Collection | Document | Notes |
|-----------|----------|-------|
| `versions` | `{_id: "EASY", name, language, license, attribution, source}` | tiny |
| `chapters` | `{_id: "EASY:JHN.1", versionId, ref, audio: {url, durationMs, narrator, provenance}, verses: [{ref, n, textEn, textEs, phrasePairs[], startMs, endMs, timingMethod, timingConfidence, translation: {method, model, promptVersion, reviewed}}], provenance}` | ≈ 10–40 KB each |
| `songs` | `{_id, youtubeVideoId, title, artist, offsetMs, lyricsSource, lines: [{idx, startMs, endMs, textEn, textEs, phrasePairs[]}], provenance}` | private |
| `cards` | `{_id, userId, kind: "verse"\|"lyric", sourceRef: {chapterId, verseRef} \| {songId, lineIdx}, snapshot: {textEn, textEs, startMs, endMs, audioRef}, srs: {stage, fsrs, dueAt, consecutiveAgain, lastRatings, mastered}, createdAt, suspended}` | snapshot avoids joins in reviews |
| `review_logs` | `{_id, cardId, userId, reviewedAt, rating, stageAtReview, hintUsed, elapsedMs}` | append-only |
| `app_config` | `{_id: key, value}` | ladder thresholds, daily limits |

Required indexes: `cards {userId:1, "srs.dueAt":1}`, `cards {userId:1, "sourceRef.chapterId":1, "sourceRef.verseRef":1}` unique, `review_logs {cardId:1, reviewedAt:-1}`, `songs {youtubeVideoId:1}` unique. Indexes are created by `scripts/db/ensure-indexes.ts`, never ad hoc.

### Storage budget
- Whole Bible text + Spanish + phrase pairs + timings is estimated at tens of MB, well under 512 MB. Every story that adds content must note the estimated size growth.
- **Audio never goes into MongoDB** (no GridFS). Chapter audio is either streamed from the provider URL when its terms allow it, or stored in an object storage free tier (e.g., Vercel Blob, Cloudflare R2). That choice is a separate ADR in story S-003.
- Raw API payloads are cached on disk in `scripts/content/data/raw/` (gitignored), not in MongoDB.
- Pipeline writes use `bulkWrite` in batches to respect the ~100 ops/s limit.

### Content pipeline without Python
- TypeScript scripts in `scripts/content/` run locally with `tsx`, reusing `src/schemas` and `src/server/db`.
- Forced alignment (ADR-0005): run **whisper.cpp** (native CLI) or **Transformers.js Whisper** locally to get word timestamps, then match them to the known verse text in TypeScript. ffmpeg for audio conversion. These run on the owner's machine only, never in the deployed app.
- Provider verse timings are still preferred whenever available.

### Tooling
pnpm · TypeScript strict · ESLint + Prettier · Vitest · `mongodb-memory-server` (integration) · Playwright (e2e) · `ts-fsrs`.

## Consequences
- One language, one repo, one deploy target (e.g., Vercel Hobby for personal use; hosting ADR at deploy time).
- Forced alignment is less turnkey than Python tools; mitigated by preferring provider timings and keeping a manual correction UI.
- No relational integrity: services must keep `cards.snapshot` consistent when a translation or timing is corrected (a `resync` service updates snapshots).
- Free cluster may pause when idle; acceptable for personal use. Keep a `pnpm db:backup` script (mongodump to a local file).

## Verification
S-001: app runs locally, connects to Atlas, `ensure-indexes` passes, CI green.
After John (21 chapters) is ingested: database size reported < 10 MB.
