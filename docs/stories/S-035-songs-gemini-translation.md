---
id: S-035
title: "Songs API: automatic EN→ES translation with the Gemini free tier"
type: feature
status: done
size: L
epic: Songs
depends_on: [S-034]
adrs: [ADR-0004, ADR-0010, ADR-0011] # ADR-0011 (Accepted) supersedes ADR-0004
needs: [architect, licensing-guardian, translation-engineer]
created_at: 2026-12-19
closed_at: 2026-12-19
---

# S-035 — Songs API: automatic EN→ES translation with the Gemini free tier

## User story

As a learner (the owner), I want a song I add through the API to get its Spanish lines automatically, so that it reaches Canciones without me opening a Claude session, and when the automatic path cannot finish, the song simply waits for the in-session translation I use today.

## Context

- S-034 leaves every API-added song in `pendingTranslation`; Spanish lines are written by Claude in a session (owner does not pay for the Claude API; ADR-0004 still names the Claude API as primary, ADR-0010 left the amendment to this story).
- Owner's intent (verbatim): "translates lyric lines EN→ES with Gemini free tier (text model gemini-3.8-flash or Flash-Lite, prompt from faithful-translation skill + glossary, JSON output textEs + phrasePairs), validates with the song-check validators, and publishes to MongoDB. If translation fails validation or quota, the song stays in status pendingTranslation and Claude translates it in a session (current procedure)."
- The exact model id (`gemini-3.8-flash` or a Flash-Lite variant) is **not verified**; it must be confirmed against Google's current docs at planning.
- The key is `GEMINI_API_KEY` in the environment (already set in `.env.local`). Billing must never be linked to that key: the free tier is the only tier used, so exhausting it means "wait", never "pay".
- One translation shape for both paths: in-session and Gemini must produce the same stored result, so there is a single set of validators (`song-check`) and a single prompt/glossary source (`faithful-translation`, ADR-0004). This implies a translator port with two adapters (architect decides how).
- Privacy: lyrics are copyrighted and private (ADR-0006, S-011 L1-L5). Sending them to Google is a new third-party disclosure. The Gemini free tier may use submitted data to improve Google products and allow human review; `licensing-guardian` must rule on that before any code runs.
- Method fit: the Spanish keeps the existing faithful-mirror rules (meaning first, no grammar notes); no card, stage or scheduling change. `learning-designer` is not needed; `translation-engineer` owns prompt and validators.

## Acceptance criteria

AC1 — Automatic translation publishes the song
Given a song that finished ingestion (`pendingTranslation`), a configured Gemini key and quota available
When the automatic translation runs for that song
Then every lyric line gets Spanish text and phrase pairs, the song passes the same checks as `song-check` today, and its status becomes `published`
And it appears in Canciones with its offset, title and artist kept
And the stored translation records that it was produced by Gemini, with the model id and the prompt version

AC2 — Same shape and same checks as in-session
Given one song translated automatically and one translated in a Claude session
When both are stored
Then both have the same fields and pass the same validators (every line has Spanish, phrase pairs rebuild the English, glossary terms respected, repeated lines share one translation)
And the stored translation says which path produced it

AC3 — Failed validation keeps the song waiting (negative)
Given Gemini returns an answer that fails a check (missing line, phrase pairs that do not rebuild the English, glossary term wrong, not valid JSON)
When the automatic translation finishes
Then nothing is published, no Spanish is visible to the learner, and the song stays `pendingTranslation`
And the status answer carries a short reason code (for example `translationInvalid`) and no lyric text
And the owner can still translate and publish it in a session with the current procedure, with the same result as before this story

AC4 — Quota or rate limit keeps the song waiting (negative)
Given Gemini answers with a quota or rate-limit error (for example 429) or does not answer
When the automatic translation runs
Then the song stays `pendingTranslation` with a reason code (for example `translatorQuotaExceeded` or `translatorUnavailable`)
And the app does not retry in a loop and does not call Gemini again before the delay the provider asked for
And a later attempt (owner-triggered) is allowed

AC5 — No key, no automatic attempt (negative)
Given `GEMINI_API_KEY` is missing or empty
When a song reaches `pendingTranslation`
Then no request leaves the server to Google, the song waits for the in-session procedure, and the API from S-034 behaves exactly as before

AC6 — Lyrics and key stay private
Given any answer, log line or error produced by the translation step
Then it never contains lyric text, Spanish lines, the Gemini key, or Google's raw answer
And the lyrics are sent only to Gemini and only for the song being translated
And the key is read from the environment only, with an entry in `.env.example` and no value in git

AC7 — No duplicate or concurrent translation
Given a song is already being translated, or is already `published`
When another automatic translation is requested for it
Then no second Gemini call is made and nothing already published is overwritten

AC8 — Free tier only
Given the app runs with the owner's key
Then the app never calls a paid or billing-linked endpoint, and the plan records the free-tier limits it respects (requests per minute/day) so a normal song stays inside them

## Out of scope

- Paying for any API, linking billing, or using the Claude API (owner decision: no paid APIs).
- Translating Bible chapters automatically (S-023's flow is unchanged).
- A UI to review or fix translations (S-016) or to trigger translation from the browser.
- Cross-checking with DeepL/Google Translate (ADR-0004 optional fallback).
- Automatic retry queues or schedulers that keep trying until quota returns.
- Changing how songs look, are played, or are mined into the deck (S-013).
- Searching LRCLIB by title and artist (S-036).

## Open questions

- Trigger: does translation start by itself right after ingestion finishes, or only when the owner asks (for example a second request or a command)? Affects API contract and quota use. (Owner / architect)
- Where does automatic publishing run? Today publishing is a local command that writes from the owner's machine; this story needs the server process to write the published song to MongoDB. (architect)
- Model id: `gemini-3.8-flash` vs a Flash-Lite variant; confirm the exact id, free-tier limits and structured-output support at planning. Not verified. (architect / translation-engineer)
- Licensing: is sending lyrics to Google's free tier acceptable for private v1 (data used to improve products, human reviewers) and what does it mean for a public release? (licensing-guardian)
- ADR-0004: amend (in-session primary, Gemini adapter, Claude API removed as option) or supersede with a new ADR? It is still only "Proposed". (architect / owner)
- Should the owner be able to opt out per song (send nothing to Google) even with the key set? (Owner)
- Is a cap of Gemini calls per day wanted so a batch of songs cannot burn the free quota? (Owner)

<!-- Sections below are appended by agents during the workflow -->

## Plan

(architect, 2026-12-19) Decision record: **ADR-0011 Spanish mirror translation: in-session and Gemini free tier
behind one translator port (Proposed, supersedes ADR-0004)**. Builds on ADR-0010 (accepted). No code written.

### Gemini facts verified (2026-12-19, primary sources; `ai.google.dev/gemini-api/docs/*` redirects to `aistudio.google.com/docs/*`)

| Fact              | Finding                                                                                                                                                                                                                                                                                                                           | Source                                                                                                                     |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Model id          | `gemini-3.8-flash` exists, **Stable** ("previous-generation Flash"). Flash-Lite: `gemini-3.5-flash-lite` and `gemini-3.1-flash-lite`, Stable. No shutdown dates listed.                                                                                                                                                           | https://aistudio.google.com/docs/models                                                                                    |
| Free tier         | All of them have a free tier. Free tier: "Content used to improve our products" = **Yes** (paid = No).                                                                                                                                                                                                                            | https://aistudio.google.com/docs/pricing                                                                                   |
| Free-tier limits  | **Not published** for Flash / Flash-Lite text models; shown only in the AI Studio rate-limit dashboard, "not guaranteed". RPD resets at midnight Pacific time.                                                                                                                                                                    | https://aistudio.google.com/docs/rate-limits                                                                               |
| 429 shape         | `rate_limit_exceeded` (per minute), `quota_exceeded` (daily), `too_many_requests`; 503 `service_unavailable`; 400 `failed_precondition` (billing); 403 `permission_denied`. Whether a 429 carries `RetryInfo.retryDelay` or `Retry-After` is **not documented**.                                                                  | https://aistudio.google.com/docs/api-errors , https://aistudio.google.com/docs/troubleshooting                             |
| Endpoint          | `POST /v1beta/models/{model}:generateContent` ("legacy" but "remains fully supported"); response `candidates[].content.parts[].text`, `finishReason`, `usageMetadata`. The newer Interactions API stores interactions by default (`store=true`, 1 day on free tier); its REST response shape is not documented on the pages read. | https://aistudio.google.com/api-reference/generate-content , https://aistudio.google.com/docs/interactions-overview.md.txt |
| Structured output | `generationConfig.responseMimeType: "application/json"` + `responseJsonSchema`; JSON Schema subset, `minItems`/`maxItems` enforced, string-length and uniqueness keywords stripped (app must validate).                                                                                                                           | https://aistudio.google.com/docs/structured-output , generate-content reference above                                      |
| Auth              | Header `x-goog-api-key` (never the `?key=` query string).                                                                                                                                                                                                                                                                         | same pages                                                                                                                 |

**Choice:** REST `generateContent` with the built-in `fetch` (no new dependency, no stored interaction, documented
response, fake-able). Default model **`gemini-3.8-flash`**; `GEMINI_MODEL` may select only `gemini-3.8-flash` or
`gemini-3.5-flash-lite` (allow-list). SDK rejected (dependency, errors may carry payloads). See ADR-0011.

### Summary of the design

- **One translator port, two producers.** The `Ask` port (`(units, feedback) → { translations, model, usage }`) and
  the validators move from `scripts/content/lib/` to `src/server/domain/translation.ts`. Gemini is a new `Ask`
  adapter on the server; the in-session producer stays Claude writing `translation.json`. Both end in one
  `SongTranslation` shape and one pure `assembleSong(source, translation, glossary)` that runs every check
  (today's `song-check` rules + the repeated-lines rule) and builds the `Song`.
- **Trigger:** automatic, inside the same `after()` job as ingestion, right after the record reaches
  `pendingTranslation` (owner decision, Gate 1). Owner-triggered later attempt: `POST /api/songs/[id]/translation`.
- **Publishing from the server** reuses the moved functions: `assembleSong` → `publishSong(song, { insertOnly: true })`
  → `markIngestionPublished`. The local `song-publish` keeps its overwrite behavior and now calls the same functions.
- **Bounded free-tier use:** serial queue (one Gemini call at a time, ≥ 6 s apart), daily cap in MongoDB, a global
  not-before after 429/503, no retry loop. Any failure leaves the song `pendingTranslation` with a reason code.
- **No key → nothing changes:** with `GEMINI_API_KEY` missing/empty the auto step returns before any write or fetch.

### 1. Impacted areas

| Path                                                                     | Change                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/server/domain/translation.ts` (new)                                 | Moved unchanged: `validateTranslation`, `normalize` rules, `problemsOf`, `translateVerses`, types `Translation`, `GlossaryEntry`, `Ask`, `Usage`; `Unit = { ref, n, textEn }` replaces the `SourceVerse` import. Pure, no `server-only` (scripts import it). `scripts/content/lib/translation.ts` and `translate.ts` become re-exports (keeps Bible `translate`/`check` and their tests untouched). |
| `src/server/domain/song-build.ts` (new)                                  | Moved from `scripts/content/lib/songs.ts`: `lineVerses`, the core of `buildSong` as pure `assembleSong(source: SongSource, translation: SongTranslation, glossary): Song` (throws `SongNotPublishable` with `ref: rule` list, no text). Adds rule `repeat-mismatch` (lines with the same `sameText` must carry identical `textEs` and pairs).                                                       |
| `src/server/domain/glossary.ts` (new)                                    | `Glossary` Zod schema (moved from `scripts/content/lib/songs.ts`) and `loadGlossary()` that imports `scripts/content/glossary.json` statically (one file, owner keeps editing it there). If Turbopack refuses the import outside `src/`, backend-dev moves the JSON to `src/server/domain/glossary.json` and updates the two script paths (note it in Handoffs).                                    |
| `src/schemas/content.ts`                                                 | `Verse.translation` (shared by `LyricLine`): add `producer: z.enum(["session","gemini"]).optional()` (absent = session; no backfill) and `translatedAt: z.coerce.date().optional()` (licensing G6). The provider is implied by `producer: "gemini"` + `model` (`gemini-*`); no separate provider field.                                                                                             |
| `src/schemas/songs.ts`                                                   | `SongTranslation` (= today's `TranslationFile` + `producer`, default `"session"`), `SongTranslationReason`, `IngestionTranslation` sub-document, `SongStatusAnswer` extended, `TranslatorUsage` doc.                                                                                                                                                                                                |
| `src/server/services/songs/gemini.ts` (new)                              | `geminiTranslator({ apiKey, model, fetch, now, gate }) : Ask`; request/response Zod; error → `TranslatorError(reason, notBefore?)` mapping; never logs or rethrows bodies.                                                                                                                                                                                                                          |
| `src/server/services/songs/gemini-prompt.ts` (new, translation-engineer) | `PROMPT_VERSION = "songs-v1"`, system text from the `faithful-translation` skill adapted to lyric lines (no rhyme, line-by-line), glossary rendering, `responseJsonSchema`. A TS constant, not a runtime file read (works when bundled).                                                                                                                                                            |
| `src/server/services/songs/translator-gate.ts` (new)                     | Process-wide serial queue + min gap 6 s; `reserveCall()` against the daily cap and the global not-before (both in `translator_usage`); `setNotBefore(date)`; test reset export (same pattern as `sources.ts` LRCLIB queue).                                                                                                                                                                         |
| `src/server/services/songs/auto-translation.ts` (new)                    | `geminiConfig()` (env read, allow-list, cap), `runAutoTranslation(videoId, deps)`, `requestTranslation(videoId, { schedule })` for the endpoint.                                                                                                                                                                                                                                                    |
| `src/server/services/songs/ingestion.ts`                                 | `runIngestion`: after a successful `finishAttempt` to `pendingTranslation`, `await runAutoTranslation(videoId)` (same `after()` job; returns at once without a key). `answerOf`/`getIngestionStatus` add translation fields.                                                                                                                                                                        |
| `src/server/repositories/song-ingestions.ts`                             | `claimTranslation`, `finishTranslation`, translation fields in `STATUS` projection; `markIngestionPublished` also `$unset: { translation: "" }`.                                                                                                                                                                                                                                                    |
| `src/server/repositories/songs.ts`                                       | `publishSong(song, { insertOnly?: boolean }) → { written: boolean }`; insert-only = upsert with every field in `$setOnInsert` (never touches an existing song). Default behavior unchanged.                                                                                                                                                                                                         |
| `src/server/repositories/translator-usage.ts` (new)                      | `reserveDailyCall(day, cap)`, `getNotBefore()`, `pushNotBefore(until)` (never moves earlier).                                                                                                                                                                                                                                                                                                       |
| `src/server/db/collections.ts`                                           | add `translatorUsage` (`translator_usage`). No new index (all by `_id`).                                                                                                                                                                                                                                                                                                                            |
| `src/app/api/songs/[id]/translation/route.ts` (new)                      | `POST`: token first (`isAuthorized`), then `requestTranslation` with `after`.                                                                                                                                                                                                                                                                                                                       |
| `scripts/content/lib/songs.ts`                                           | `buildSong` = load files + `assembleSong`; `TranslationFile` = `SongTranslation`; `publishSongFiles` unchanged in behavior (overwrite), now through the shared functions.                                                                                                                                                                                                                           |
| `scripts/content/cli.ts`                                                 | Imports updated only. `song-translate` (Claude API) untouched.                                                                                                                                                                                                                                                                                                                                      |
| `docs/architecture.md`, `.claude/skills/faithful-translation/SKILL.md`   | New endpoint, auto step, `translator_usage`, producer field, Gemini as second producer, procedure unchanged for session. Skill: "Source of truth: ADR-0011".                                                                                                                                                                                                                                        |
| `.env.example`                                                           | **Owner action** (agents may not read or edit `.env*`): add `GEMINI_API_KEY=`, `GEMINI_MODEL=`, `GEMINI_DAILY_CALL_CAP=` with no values. `tests/unit/repo-hygiene.test.ts` asserts the names exist with empty values.                                                                                                                                                                               |

No `src/components` or page changes. The learner pages read `songs` only, as today.

### 2. Document model changes

`song_ingestions` (record stays `pendingTranslation` during and after a failed auto attempt) gains an optional sub-document:

```
translation?: {
  state: "running" | "failed"
  attempt: number          // +1 per claim; a worker writes only if still this attempt and "running"
  reason?: SongTranslationReason   // only when "failed"
  startedAt: Date; updatedAt: Date
}
```

`SongTranslationReason = "translationInvalid" | "translatorQuotaExceeded" | "translatorUnavailable" | "translatorDailyCapReached" | "translationInterrupted"`.
No Gemini text, raw answer or partial Spanish is ever stored in `song_ingestions`: a valid result goes straight to `songs`.

New collection **`translator_usage`** (tiny, `_id` only):

```
{ _id: "gemini:day:2026-12-19", calls: number }   // day = Pacific-time calendar date (RPD reset)
{ _id: "gemini:notBefore", until: Date }          // global: the quota is per Google project, not per song
```

- `reserveDailyCall`: `findOneAndUpdate({ _id, calls: { $lt: cap } }, { $inc: { calls: 1 } }, { upsert: true })`;
  E11000 on upsert = cap reached. Reserved **before** each call (a failed call still counts: conservative).
- `pushNotBefore`: `updateOne({ _id }, { $max: { until } }, { upsert: true })`.
- Day docs ≈ 60 B each; no TTL needed (≈ 22 KB/year). Optional cleanup later.

`songs` lines: `translation.producer` (`"session"` | `"gemini"`). Existing published lines have no field = session;
no backfill. New in-session publishes write `"session"` (defaulted by `SongTranslation`), so AC2 holds: both paths
store the same fields.

Claim (`claimTranslation(videoId, now, staleBefore)`), atomic:
`findOneAndUpdate({ _id, status: "pendingTranslation", $or: [ { translation: { $exists: false } }, { "translation.state": "failed" }, { "translation.state": "running", "translation.updatedAt": { $lt: staleBefore } } ] }, { $set: { "translation.state": "running", startedAt/updatedAt }, $unset: { "translation.reason": "" }, $inc: { "translation.attempt": 1 } })`
→ attempt number or null. Stale running = **10 minutes** (reads as `translationInterrupted`, re-claimable).
`finishTranslation(videoId, attempt, reason)` writes only with filter `{ _id, status: "pendingTranslation", "translation.attempt": attempt, "translation.state": "running" }`.

Backfill scripts: none.

### 3. Contract changes

Zod (`src/schemas/songs.ts`):

```
SongTranslation = z.object({
  method: z.enum(["llm","mt","manual"]), model: z.string().min(1), promptVersion: z.string().min(1),
  producer: z.enum(["session","gemini"]).default("session"),
  verses: z.array(z.object({ ref: z.string(), textEs: z.string(), phrasePairs: z.array(PhrasePair) })),
})
GeminiAnswer (gemini.ts, internal) = z.object({ lines: z.array(z.object({ ref, textEs, phrasePairs: z.array({ en, es }).min(1).max(6) })).min(1) })
SongStatusAnswer += { reason?: SongFailureReason | SongTranslationReason, translating?: true, retryAfter?: string (ISO) }
```

- `reason` with `status: "pendingTranslation"` = last auto attempt's reason; `retryAfter` only with
  `translatorQuotaExceeded` / `translatorDailyCapReached` (global not-before or next Pacific midnight).
  Without a key and without any attempt, the answer is exactly S-034's.

`GET /api/songs/[id]` — unchanged shape plus the optional fields above.
`POST /api/songs` — unchanged contract. After ingestion succeeds, the same `after()` job runs the auto step.

`POST /api/songs/[id]/translation` (new; owner-triggered later attempt; no body):

- Token checked first (same `isAuthorized`, same 401 body).
- 404 `{ error: "notFound" }` unknown/malformed id.
- 409 `{ error: "translatorNotConfigured" }` when `GEMINI_API_KEY` is missing/empty or cap = 0 (no request leaves).
- 202 `{ songId, status: "pendingTranslation", translating: true }` when the claim succeeds (work runs in `after()`).
- 200 `SongStatusAnswer` when nothing is started: `published`, not `pendingTranslation`, already running, or the
  global not-before / daily cap is active (answer carries the reason and `retryAfter`; the claim is not taken).
- No Server Actions (out of scope: no browser trigger).

Auto step (`runAutoTranslation`), all inside one try; logs only `[songs-translate] <id> attempt <n>: <outcome|reason> [http <code>]`:

1. `geminiConfig()` null (no key / cap 0) → return. Nothing written, no fetch (AC5).
2. Gate pre-check (not-before, cap) → if blocked, set `translation.failed` with reason only when a record was
   claimed; on the automatic path, claim first so the status shows the reason.
3. `claimTranslation` → null → return (AC7: running elsewhere or published).
4. `findPendingSource` → `repeatsOnce(lineVerses(source))` → `translateVerses(unique, glossary, geminiAsk)`.
   Calls per song: ⌈unique/30⌉ + at most the same number of corrective re-asks (normally 1-2 calls).
   Licensing G3: the request carries only the prompt, the glossary and `{ ref, textEn }` where `ref` is a local
   index (`"1"`, `"2"`…) mapped back to `<videoId>.<idx>` inside `gemini.ts`; no title, artist, video id, `lrclibId` or db id.
5. Any `failures` → `translationInvalid`. Else `spread` → `SongTranslation { method: "llm", model, promptVersion: "songs-v1", producer: "gemini", translatedAt }`
   → `assembleSong` (throws → `translationInvalid`) → `publishSong(song, { insertOnly: true })` → `markIngestionPublished`.
   If `written` is false (a session published first) → still `markIngestionPublished`, nothing overwritten.
6. `TranslatorError` mapping (in `gemini.ts`): 429 (any code) → `translatorQuotaExceeded` + `pushNotBefore`
   (`RetryInfo.retryDelay` or `Retry-After` if present; daily-quota marker `quota_exceeded` / `PerDay` → next
   Pacific midnight; else 60 s); 503 → `translatorUnavailable` + not-before 60 s; timeout (60 s per call),
   network, 5xx, 400, 403, 404 → `translatorUnavailable`; `finishReason` ≠ `STOP`, empty candidates, non-JSON,
   schema mismatch → `translationInvalid`; cap reached → `translatorDailyCapReached`; anything else → `translatorUnavailable`.
   A thrown `TranslatorError` aborts `translateVerses` (no further calls).

### 4. Storage impact

- `translation` sub-document ≈ 0.15 KB per pending song; removed on publish.
- `translator_usage` ≈ 60 B per day + one not-before doc.
- Published songs: same 13-33 KB as today (+ ~20 B per line for `producer`). Negligible against 512 MB.
- No binaries, no Gemini raw answers, prompts or partial translations stored anywhere in MongoDB or on disk.

### 5. Task list

| #   | Owner                  | Task                                                                                                                                                                                                                                                                                                                                                                                                    | Depends on                     | Done when                                                                                                                            |
| --- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| T1  | `qa-engineer`          | Failing AC-named tests from §6 with **invented** lyrics only; a fake Gemini `fetch` with canned answers: valid, broken reconstruction, missing line, wrong glossary term, non-JSON, `MAX_TOKENS`, 429 with `RetryInfo`, 429 daily (`quota_exceeded`), 429 bare, 503, 403, timeout. Golden: capture current `buildSong` output on a fixture before the move (scratch harness, not committed) for parity. | Gate 2                         | Tests exist and fail for the right reason; no real lyrics in git                                                                     |
| T2  | `backend-dev`          | Moves with parity: `domain/translation.ts`, `domain/song-build.ts` (`assembleSong`), `domain/glossary.ts`, re-exports in `scripts/content/lib/*`, `SongTranslation` + `producer`, `repeat-mismatch` rule, `publishSong` insert-only option. No behavior change except the new rule and `producer: "session"`.                                                                                           | T1                             | Existing tests green; parity test green; `song-check` on a fixture unchanged                                                         |
| T3  | `translation-engineer` | `gemini-prompt.ts` (`songs-v1`, skill rules for lyric lines, glossary block, `responseJsonSchema`) and `geminiTranslator` request/response parsing + error mapping in `gemini.ts`; update the `faithful-translation` skill (source ADR-0011, Gemini producer, lyrics prompt). **Can run in parallel with T2** (disjoint files; imports the `Ask` type from the T2 path, agreed in advance).             | T1                             | Unit tests for request shape (header key, no query key, model allow-list, JSON schema), answer parsing and every error mapping green |
| T4  | `backend-dev`          | `translator-gate.ts`, `translator-usage` repository + collection, `auto-translation.ts`, claim/finish in `song-ingestions`, hook in `runIngestion`, status answer fields, new route `POST /api/songs/[id]/translation`, `docs/architecture.md`.                                                                                                                                                         | T2, T3                         | AC1-AC8 tests green; typecheck/lint green                                                                                            |
| T5  | `qa-engineer`          | Full `pnpm typecheck && pnpm lint && pnpm test && pnpm e2e`; log-privacy sweep; fill `## Test map` and `## QA`. Optional owner-run live smoke (one real song, owner's key, `localhost`), never in CI.                                                                                                                                                                                                   | T4 + owner `.env.example` edit | DoD checks pass; Test map complete                                                                                                   |
| —   | `licensing-guardian`   | `## Licensing` verdict on sending lyrics to the Gemini free tier (running in parallel; not written by architect). **Blocks any real Gemini call**, including the live smoke.                                                                                                                                                                                                                            | —                              | Verdict recorded before T5's live smoke and before `/review-story` closes                                                            |
| —   | Owner                  | Add the three names to `.env.example` (no values); confirm in AI Studio that the key's project has **no billing account** and read the model's free RPD/RPM.                                                                                                                                                                                                                                            | Gate 2                         | Done before T5                                                                                                                       |

Order: T1 → (T2 ∥ T3) → T4 → T5. `content-engineer`, `alignment-engineer`, `frontend-dev` have no task.

### 6. Test strategy

Integration tests: `mongodb-memory-server`, injected fake `fetch` (no network, no real Gemini call ever), immediate
scheduler, `vi.mock("next/server")` running `after`, fake timers for not-before / Pacific day. `GEMINI_API_KEY` set
to a dummy value via `vi.stubEnv` only in tests that need it.

| AC  | Level              | Location                                                                                                       | What it proves                                                                                                                                                                                                                                                                                                                                                      |
| --- | ------------------ | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC1 | integration        | `tests/integration/songs-auto-translation.test.ts`                                                             | POST → `pendingTranslation` → auto step → `published`; song in `songs` with offset/title/artist from the request; every line has `textEs`, pairs, `translation { method: "llm", model: "gemini-3.8-flash", promptVersion: "songs-v1", producer: "gemini", translatedAt, reviewed: false }`; `listSongs` includes it; request body has no video id/title/artist (G3) |
| AC2 | integration + unit | `songs-auto-translation.test.ts`, `tests/unit/song-build.test.ts`                                              | Same fixture published by `publishSongFiles` (session file) and by the auto step: same key set per line, only `producer`/`model`/`promptVersion` differ; `assembleSong` rejects reconstruction, glossary, missing line and `repeat-mismatch` for both producers                                                                                                     |
| AC3 | integration        | `songs-auto-translation.test.ts`                                                                               | each invalid canned answer (missing line, bad pairs, glossary, non-JSON, `MAX_TOKENS`) after the one re-ask → no `songs` doc, status `pendingTranslation` + `translationInvalid`, answer has no lyric/Spanish text; then `song-pull` + session file + `publishSongFiles` publishes as before                                                                        |
| AC4 | unit + integration | `tests/unit/gemini-translator.test.ts`, `tests/unit/translator-gate.test.ts`, `songs-auto-translation.test.ts` | 429 → `translatorQuotaExceeded`, exactly one fetch, `notBefore` from `retryDelay` / `Retry-After` / 60 s / next Pacific midnight; a second song inside the window → zero fetches; 503/timeout → `translatorUnavailable`; after the window `POST …/translation` → 202 and a call                                                                                     |
| AC5 | integration        | `songs-auto-translation.test.ts`, existing `songs-api.test.ts`                                                 | no key (unset and empty) → fake fetch never called with the Gemini host, no `translation` field, status answer deep-equals S-034's; `POST …/translation` → 409; all S-034 tests unchanged and green                                                                                                                                                                 |
| AC6 | integration + unit | console spies over every scenario; `tests/unit/repo-hygiene.test.ts`; `gemini-translator.test.ts`              | no fixture lyric, Spanish, dummy key or fake Google body in any log or response; key only in `x-goog-api-key` header, URL has no `key=`; only the one song's unique lines in the request body; `.env.example` has the three names with empty values                                                                                                                 |
| AC7 | integration        | `songs-auto-translation.test.ts`                                                                               | `Promise.all` of two `POST …/translation` (and auto + POST) → one Gemini call; running → 200 `translating`; published (pre-seeded `songs` doc with different Spanish) → no call, doc unchanged; stale running (> 10 min) re-claimable; old attempt cannot overwrite a newer one                                                                                     |
| AC8 | unit               | `translator-gate.test.ts`, `gemini-translator.test.ts`                                                         | host is `generativelanguage.googleapis.com`, path only `:generateContent`, model outside allow-list refused (falls back to default, logged as config warning without value); daily cap: call `cap+1` on the same Pacific day refused with zero fetch, new day allowed; serial queue: two concurrent asks → second starts ≥ 6 s after the first                      |

### 7. Risks & mitigations

- **Lyrics disclosed to Google's free tier** (may improve products, human review): licensing verdict before any real
  call; only unique lines of one song; no title, artist or ids in the request (local line indexes only, G3); owner can unset the key to stop (G8).
- **Recitation / safety stops** (`finishReason` other than `STOP`): `translationInvalid`, song left for the session; never split or disguise lyrics to pass filters (G11).
- **Billing linked by mistake** would turn quota errors into charges: owner procedure (no billing account on the
  project), daily cap as hard bound, model allow-list, no batch/cache/other endpoints.
- **Free-tier limits unknown / changing:** default cap 20 calls/day and ≥ 6 s spacing (≤ 10 RPM); owner adjusts the
  cap from the AI Studio dashboard; quota errors just fall back to the session.
- **429 body shape undocumented:** parse `RetryInfo` and `Retry-After` defensively, fall back to 60 s / next
  Pacific midnight; never shorten the wait.
- **`generateContent` labelled legacy:** isolated in `gemini.ts`; ADR-0011 revisit trigger.
- **Lyrics leaking through errors** (Zod errors on the answer contain Spanish; fetch errors may contain the URL):
  map to reason codes, log only `error.name` and HTTP status, key in a header, never `error.message`.
- **`after()` lost during a long Gemini call** (dev reload): attempt numbers + 10-minute stale rule →
  `translationInterrupted`, re-triggerable; S-018 rechecks function duration when hosted.
- **New `repeat-mismatch` rule refuses an in-session file** that gave repeats different Spanish: intended by AC2;
  the error lists the refs so the session fixes them.
- **Moving validators breaks the Bible pipeline:** re-exports keep import paths; existing `pipeline`/`pairs`/`content`
  tests stay green; parity golden before the move.
- **Glossary import outside `src/`** may be refused by the bundler: fallback move described in §1.
- **Owner cannot run `.env.example` edits through agents** (deny rule): listed as owner action; hygiene test catches it.

### 8. Needs licensing review?

**Yes.** New third-party disclosure of copyrighted, private lyrics to Google (Gemini API free tier, data used to
improve products) and a new derived translation producer. `licensing-guardian` writes `## Licensing` in parallel.

### Gate 2 decisions for the owner

1. Accept **ADR-0011** (supersedes ADR-0004): translator port, Gemini free tier via REST `generateContent`, no SDK.
2. Model: **`gemini-3.8-flash`** default (better faithfulness) vs `gemini-3.5-flash-lite` (likely higher free quota); both allow-listed.
3. Daily cap default **20 Gemini calls per Pacific-time day** (`GEMINI_DAILY_CALL_CAP`; 0 = off), ≥ 6 s between calls.
4. One corrective re-ask per batch (skill rule "retry once with the validator error"); not a retry loop. Alternative: single call, no re-ask.
5. Owner-triggered retry is a new endpoint `POST /api/songs/[id]/translation` (re-POSTing `/api/songs` stays as S-034).
6. New `repeat-mismatch` check applies to in-session songs too.
7. Owner actions: `.env.example` names; confirm no billing on the key's project; read free RPD/RPM in AI Studio.
8. Licensing (from `## Licensing`, private v1 = NEEDS-PERMISSION): either publisher permission per song or an
   explicit owner risk-acceptance entry under `## Owner decisions`. Code and fake-based tests can proceed; **no real
   Gemini call** (live smoke included) until this is recorded. The plan already applies G1-G12 (G3 local line
   indexes only, G6 `translatedAt`, G11 filter stops → `translationInvalid`).

## Licensing

Verdict by `licensing-guardian`, 2026-12-19. Terms checked that day. Builds on S-011 (L1–L5, Y1–Y8) and S-034 (A1–A8); all of them still apply. New here: a third-party processor (Google Gemini API, free tier) receives lyric lines.

Sources read (checked 2026-12-19):

- Gemini API Additional Terms of Service, "Effective March 23, 2026": https://aistudio.google.com/docs/terms (redirect from https://ai.google.dev/gemini-api/terms).
- Google APIs Terms of Service, "Last modified: November 9, 2021" (incorporated by the Additional Terms): https://developers.google.com/terms
- Generative AI Prohibited Use Policy, "Last Modified: December 17, 2024": https://policies.google.com/terms/generative-ai/use-policy
- Pricing (free vs paid tier): https://aistudio.google.com/docs/pricing (redirect from https://ai.google.dev/gemini-api/docs/pricing); billing: https://aistudio.google.com/docs/billing; regions: https://aistudio.google.com/docs/available-regions

What the terms say (quoted):

- Free-tier data use: "Google uses the content you submit to the Services and any generated responses to provide, improve, and develop Google products"; "human reviewers may read, annotate, and process your API input and output"; "Do not submit sensitive, confidential, or personal information to the Unpaid Services." Pricing page, Free tier: "Content used to improve our products".
- Rights in what we submit (Google APIs ToS §5b): we grant Google "a perpetual, irrevocable, worldwide, sublicensable, royalty-free, and non-exclusive license to Use content submitted"; "Before you submit content to our APIs through your API Client, you will ensure that you have the necessary rights … to grant us the license." Prohibited Use Policy 1.6: no use that "Violates the rights of others, including privacy and intellectual property rights".
- Audience: the API "is for developers building with Google AI models for professional or business purposes, not for consumer use"; "You must be 18 years of age or older"; access only "within an available region"; "You may use only Paid Services when making API Clients available to users in the European Economic Area" (also UK and Switzerland); no models that compete with the Services.
- Output: "Google won't claim ownership over that content"; "You're responsible for your use of generated content". No attribution of Gemini is required by Google.
- Billing: "Upgrading from the Free Tier to the Paid Tier means linking a billing account" (prepay, usually at least $5). Paid tier: prompts and responses are not used to improve products, only logged for a limited time for abuse detection. Paid is out of scope (owner decision) and must stay so.

| Item                                                                               | Source                                                                            | Terms link (checked 2026-12-19)                                                                                                                 | Conditions               | Private v1                                                                                        | Public release                                              |
| ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Lyric lines sent for EN→ES translation                                             | Google Gemini API, free tier (lyrics © their authors and publishers, from LRCLIB) | https://aistudio.google.com/docs/terms ; https://developers.google.com/terms (§5b) ; https://policies.google.com/terms/generative-ai/use-policy | G1–G12                   | **NEEDS-PERMISSION** (see below)                                                                  | **BLOCKED**                                                 |
| Spanish lines and phrase pairs produced by Gemini, stored as the study translation | Derivative of the lyrics; Google claims no ownership                              | https://aistudio.google.com/docs/terms                                                                                                          | G5–G7, G10, L1–L2, L4–L5 | OK-personal-only (same as the Claude in-session translation, S-011) once the row above is cleared | NEEDS-PERMISSION from each publisher (unchanged from S-011) |
| Translation run by the server after ingestion                                      | This app                                                                          | —                                                                                                                                               | G9, A6, A8               | OK on localhost with the token                                                                    | Real user auth (S-018) before any network access            |

**Why NEEDS-PERMISSION for private v1.** Google's terms make the sender promise it holds the rights to give Google a perpetual, sublicensable licence to the submitted text, and the free tier uses that text to improve Google products with possible human review. The owner does not hold those rights in the lyrics; LRCLIB grants none. This is a wider disclosure than the S-011 verdict (Claude translating in a session, no training use). The practical copyright exposure of private, line-level study use is low, but the terms condition is not met, so this is not `OK`. Until one of the two clearances below is recorded, the code may be built and tested with invented lyrics and a fake Gemini client, but **no real lyric line may be sent to Google**:

1. **Publisher permission** for each song (draft email below), or
2. **Owner risk acceptance**: an explicit entry under `## Owner decisions` saying the owner accepts sending copyrighted lyric lines to the Gemini free tier (training use and human review) for private study, knowing Google APIs ToS §5b is not strictly met. This is the owner's decision, not the agent's.

**Why BLOCKED for public release.** Lyrics are already blocked without a licensed provider (S-011); free-tier use is not allowed for API clients offered to users in the EEA, UK or Switzerland, and the paid tier is excluded by the owner; the API needs users 18+ and extra duties if the app may be used by minors; the free quota is per owner key, not per user. A public release needs a licensed lyrics source, publisher permission for translations, and a new review of the translation provider.

Conditions the implementation must keep:

- **G1 Key env-only.** `GEMINI_API_KEY` is read from the environment only; `.env.example` holds the name with no value; never in git, logs, responses, errors, fixtures or the URL query string (send it in the `x-goog-api-key` header).
- **G2 Free tier only, never billing.** The key belongs to an AI Studio project with no linked billing account; the owner confirms in AI Studio that the project shows the Free tier before the first real call, and never clicks "Set up billing" on it. The app calls only the standard `generateContent` endpoint of a model listed as free (pricing page: e.g. `gemini-3.8-flash`, `gemini-3.5-flash-lite`; the architect confirms the id). No Batch, Flex, Priority, grounding/Search, file upload, context caching or other features that are paid or not needed.
- **G3 Send only lyric lines.** Each request carries the fixed prompt, the glossary and the English lines of one song. No title, artist, YouTube id, `lrclibId`, database ids, tokens, owner data or any personal information (the terms forbid personal or confidential data on the free tier).
- **G4 Only the song being translated, bounded.** One song per attempt; the daily cap (owner decision) is checked before any request leaves the server; no retry loops; on 429 honor the provider's retry delay (AC4); no prefetching or batch translation of the library.
- **G5 No raw responses stored.** Only validated `textEs` and phrase pairs are stored. Google's raw answer, the prompt with lyrics, and rejected outputs never go to MongoDB, files, logs or error reasons (AC6). Reason codes only.
- **G6 Provenance.** Each stored translation records the path (`gemini` vs in-session), provider `google-gemini`, the exact model id returned/used, the prompt version, `translatedAt`, `method: llm`, `reviewed: false` (AC1, AC2), so Gemini output can be found and deleted later.
- **G7 Private storage only (L1–L2, L4).** Gemini output stays in the private database and gitignored files; never in git, fixtures, screenshots or public responses. Tests use invented lyric text and a fake Gemini client; no test or CI job calls the real API.
- **G8 Kill switch.** Key missing or empty means zero requests to Google (AC5). Removing the key stops all disclosure with no code change.
- **G9 Localhost only (A8).** Translation runs only server-side, started by an authenticated ingestion; no browser trigger, no network exposure until S-018.
- **G10 Attribution unchanged.** Both paths show the existing L5 text exactly, so the song page does not change: «Traducción de estudio generada automáticamente (no oficial).» No Gemini attribution is required by Google; do not add a different label per path.
- **G11 Do not fight the model's filters.** If Gemini stops for recitation, safety or similar reasons, treat it as `translationInvalid` (AC3) and leave the song for the in-session procedure. Never obfuscate, split or disguise lyrics to get past those filters.
- **G12 Re-check terms** before the first real call if more than 30 days have passed since 2026-12-19, and before any public release. The owner's country of use must be on the available-regions list.

Draft permission request (not sent; one per publisher of each song added through the API):

> Subject: Permission request: personal English-learning use of the lyrics of "<song title>"
>
> Hello,
>
> I am a solo developer building a free, open-source, private web app that I use alone to learn English through worship songs. The app plays the official YouTube video (embedded, never downloaded) and shows the synchronized lyrics with a line-by-line Spanish study translation.
>
> I would like your permission to send the English lyric lines of "<song title>" by <artist> to the Google Gemini API (free tier) to produce that Spanish study translation. Please note that Google's free tier may use submitted text to improve its products, and human reviewers may read it. The lyrics and the translation are stored only in my private database, are not published or distributed, and are labelled "unofficial study translation". Credit to the authors and publisher is shown on the song page.
>
> If you prefer that I do not do this, I will not send the lyrics, and I will remove any stored translation on request.
>
> Thank you,
> <name>

### Implementation check (licensing-guardian, 2026-12-19): CHANGES_REQUESTED

Read on branch `story/S-035-…` (worktree `bible-melody-S-035`): `src/server/services/songs/{gemini,gemini-config,gemini-prompt,auto-translation,translator-gate,ingestion}.ts`, `src/server/domain/{translation,song-build}.ts`, `src/schemas/{songs,content}.ts`, `src/app/api/songs/[id]/translation/route.ts`, `src/i18n/es.ts`, test helpers and stubs. `.env*` not read. Terms not re-fetched (same day as the verdict above; G12 window open).

| #   | Result                      | Evidence                                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | Met                         | `geminiConfig` reads `process.env.GEMINI_API_KEY` only; key sent in `x-goog-api-key` header, URL has no `key=` (`gemini.ts` `call`). No key in logs, errors (`TranslatorError` message = reason code, no `cause`). `.env.example` names still an owner edit (hygiene tests red).                                                                                                                         |
| G2  | Met (code side)             | Host fixed to `generativelanguage.googleapis.com`, path only `/v1beta/models/{model}:generateContent`; `ALLOWED_MODELS` = `gemini-3.8-flash`, `gemini-3.5-flash-lite`; constructor refuses others; body has only `systemInstruction`, `contents`, `generationConfig` (JSON schema, temperature). No Batch, tools/grounding, files or cachedContents. Owner still must confirm "no billing" in AI Studio. |
| G3  | Met                         | Wire units are `{ ref: "1".., textEn }` with local indexes; refs mapped back in `gemini.ts`; prompt has rules + glossary only; no title, artist, video id, `lrclibId` or db id. Corrective feedback carries local ref + rule names only.                                                                                                                                                                 |
| G4  | Met                         | One song per attempt (atomic claim); serial gate, 6 s gap; `reserveCall` checks not-before and reserves the daily cap before each fetch; `translateVerses` = one call per 30-line part + at most one re-ask, a `TranslatorError` aborts; 429 honours the larger of `RetryInfo`/`Retry-After`, never shorter, daily → next Pacific midnight; `pushNotBefore` uses `$max`. No scheduler or retry loop.     |
| G5  | Met                         | Only validated `textEs`/`phrasePairs` reach `songs`; `song_ingestions.translation` holds state/attempt/reason/dates only; logs are `[songs-translate] <id> attempt <n>: <reason                                                                                                                                                                                                                          | published>`or`error.name`. |
| G6  | Met (as approved at Gate 2) | `method: "llm"`, `model`, `promptVersion: "songs-v1"`, `producer: "gemini"`, `translatedAt`, `reviewed: false`. Provider is implied by `producer: "gemini"` + `gemini-*` model (Plan §1, accepted); no separate `google-gemini` field, still findable and deletable.                                                                                                                                     |
| G7  | Met                         | Tests use invented lyrics and `vi.stubGlobal("fetch", …)` fakes; vitest does not load `.env*`; no test can reach Google.                                                                                                                                                                                                                                                                                 |
| G8  | Met                         | No/blank key or cap 0 → `geminiConfig()` null → `runAutoTranslation` returns before any write or fetch; endpoint answers 409.                                                                                                                                                                                                                                                                            |
| G9  | Met                         | Only callers: `runIngestion` (from token-checked `POST /api/songs`) and token-checked `POST /api/songs/[id]/translation`; no Server Action or browser trigger.                                                                                                                                                                                                                                           |
| G10 | Met                         | No change under `src/app` pages or `src/components`; label stays «Traducción de estudio generada automáticamente (no oficial).» for both paths.                                                                                                                                                                                                                                                          |
| G11 | Met                         | `finishReason` other than `STOP`, no candidate, non-JSON or schema mismatch → `translationInvalid`; no splitting or disguising of lines.                                                                                                                                                                                                                                                                 |
| G12 | Open (owner)                | Re-check terms before the first real call if after 2027-01-18, and before any public release.                                                                                                                                                                                                                                                                                                            |

**Blocking finding — option B is not enforced by code.** Nothing calls Gemini without a key, and no automated path runs without an authenticated ingestion. But the key is already set in the owner's `.env.local` (story Context). With this branch merged, the next real `POST /api/songs` runs the auto step and **sends real lyric lines to the Gemini free tier**, which contradicts the Gate 2 decision (option B: no real lyric line until publisher permission or an explicit risk acceptance is recorded). Relying on memory to empty the key is not enough for a terms condition that is currently unmet.

Fix (any one flips this to PASS; G1–G11 need no re-check):

1. **Preferred (code):** a required explicit opt-in, e.g. `GEMINI_LYRICS_OPT_IN=yes`; without it `geminiConfig()` returns null (same kill-switch path, 409 on the endpoint). Add one AC5-style test (key set, opt-in missing → zero fetch) and the name to `.env.example` (owner edit). The owner sets it only after recording the risk acceptance or permission under `## Owner decisions`.
2. **Owner-only alternative:** the owner empties `GEMINI_API_KEY` in `.env.local` (and any other environment) before merging, and records that under `## Owner decisions`, with the note that setting it again requires the licensing entry first.

Verdicts in the table above are unchanged: private v1 NEEDS-PERMISSION (until cleared), public release BLOCKED.

### Re-check (loop 1) (licensing-guardian, 2026-12-19): PASS

Read on worktree `bible-melody-S-035`, latest commit: `src/server/services/songs/{gemini-config,auto-translation,translator-gate}.ts`, `tests/unit/gemini-config.test.ts`, `tests/integration/songs-auto-translation.test.ts` (AC5), `tests/integration/translator-usage.test.ts`, `tests/unit/repo-hygiene.test.ts`, `docs/architecture.md`, `.claude/skills/faithful-translation/SKILL.md`. `.env*` not read. Terms not re-fetched (same day; G12 window open). Tests were read, not run by licensing-guardian; the results rely on the fix-loop handoff and the QA run.

- **Blocking finding resolved (fix 1, preferred).** `geminiConfig()` returns null unless `env.GEMINI_LYRICS_OPT_IN === "yes"` (exact, case-sensitive, checked before the key). The only `geminiTranslator(...)` construction in `src/` is in `auto-translation.ts`, reached only after `runAutoTranslation` / `requestTranslation` get a non-null `geminiConfig()`; without the opt-in the auto step returns before any write or fetch and the endpoint answers 409 `translatorNotConfigured`. Defense in depth: `translatorGate.reserveCall()` reads `geminiConfig()?.cap ?? 0`, so it refuses any call with no opt-in. `scripts/` has no Gemini path.
- **Tests.** Unit: key + opt-in unset / empty / `no` / `YES` / `true` / ` yes ` → null; key + `yes` → enabled. Integration AC5: with the opt-in missing, `no` or `YES`, zero Gemini requests, the song stays `pendingTranslation`, nothing is stored, and the endpoint returns 409 with zero calls. Hygiene: `.env.example` must name `GEMINI_LYRICS_OPT_IN` with no value.
- **Docs.** `docs/architecture.md` and the faithful-translation skill say that nothing is sent without `GEMINI_LYRICS_OPT_IN=yes` and that the owner sets it only after recording the licensing decision.
- G1–G11 unchanged; no re-check needed. G12 still open (owner).

Owner actions (not blocking this PASS): add `GEMINI_LYRICS_OPT_IN=` (no value) to `.env.example`; keep `GEMINI_LYRICS_OPT_IN` unset in every environment until publisher permission or an explicit risk acceptance is recorded under `## Owner decisions`. Option B (no real lyric line to Gemini, no live smoke) still applies until then. Table verdicts unchanged: private v1 NEEDS-PERMISSION (until cleared), public release BLOCKED.

## Test map

Shared helpers and fixtures: `tests/helpers/gemini-fake.ts` (fake Gemini fetch, canned answers, typed lazy loaders = the contract), `tests/fixtures/songs/golden-song.json` + `golden-translation.json` (today's `buildSong` output, captured before the move; invented lyrics).

| AC  | Test                                                                                                                                                                                                                                                                                                                                                                                                                                   | Status                                                                                         |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| AC1 | tests/integration/songs-auto-translation.test.ts :: "AC1 a song added through the API is published with Gemini provenance…", "AC1 one Gemini call carries only the four unique lines…", "AC1 the request has no video id, title, artist or LRCLIB id (G3)…"; tests/unit/gemini-translator.test.ts :: "AC1 returns translations under the caller's refs…"                                                                               | PASS (T5)                                                                                      |
| AC2 | tests/unit/song-build.test.ts :: "AC2 …" (producer default, translation provenance fields, assembleSong for session and gemini, refusals incl. repeat-mismatch, loadGlossary) and parity "the script path builds the golden song…" (green, guards the move); tests/integration/songs-auto-translation.test.ts :: "AC2 a Gemini song and a session song have the same fields per line…"                                                 | PASS (T5); parity green                                                                        |
| AC3 | tests/integration/songs-auto-translation.test.ts :: "AC3 <missing line                                                                                                                                                                                                                                                                                                                                                                 | broken reconstruction                                                                          | wrong glossary | not JSON                                                                                                                                                                                                                                             | MAX_TOKENS                                                                                                                                                                                                                                                                                                                                | RECITATION>…", "AC3 the corrective re-ask can repair…", "AC3 after a failed attempt the in-session procedure publishes…"; tests/unit/gemini-translator.test.ts :: "AC3 …" (invalid answers map to translationInvalid) | PASS (T5) |
| AC4 | tests/integration/songs-auto-translation.test.ts :: "AC4 <429 RetryInfo                                                                                                                                                                                                                                                                                                                                                                | bare 429                                                                                       | daily 429      | 503                                                                                                                                                                                                                                                  | 403>…", "AC4 a second song inside the window…", "AC4 a network failure…"; tests/unit/gemini-translator.test.ts :: "AC4 …" (reason + not-before per error, timeout); tests/unit/translator-gate.test.ts :: "AC4 the next Pacific midnight…"; tests/integration/translator-usage.test.ts :: "AC4 …" (not-before never earlier, gate window) | PASS (T5)                                                                                                                                                                                                             |
| AC5 | tests/integration/songs-auto-translation.test.ts :: "AC5 with the key <unset                                                                                                                                                                                                                                                                                                                                                           | empty                                                                                          | blank          | a cap of 0>…", "AC5 the endpoint checks the token…", "AC5 an unknown or malformed id…"; tests/unit/gemini-config.test.ts :: "AC5 geminiConfig is null when…". S-034 behavior itself: existing tests/integration/songs-api.test.ts (unchanged, green) | PASS (T5); S-034 suite green                                                                                                                                                                                                                                                                                                              |
| AC6 | tests/integration/songs-auto-translation.test.ts :: "AC6 no log line, answer or stored record shows lyrics…", "AC6 the lyrics go only to Gemini…"; tests/unit/gemini-translator.test.ts :: "AC6 …" (header key, no key in URL, no video id in body, errors expose only reason); tests/unit/repo-hygiene.test.ts :: "AC6 .env.example names GEMINI_* with no value" (owner action), "AC6 no tracked file contains a Google API key"     | PASS (T5) except the 3 `.env.example` hygiene tests: FAIL until the owner edits `.env.example` |
| AC7 | tests/integration/songs-auto-translation.test.ts :: "AC7 …" (two simultaneous requests, request while running, published never overwritten, session publishes meanwhile, stale/fresh running, claim/finish atomic, failed never claimed, insert-only publish, default publish unchanged)                                                                                                                                               | PASS (T5)                                                                                      |
| AC8 | tests/unit/gemini-translator.test.ts :: "AC8 …" (endpoint, model allow-list, JSON schema only, cap before request); tests/unit/translator-gate.test.ts :: "AC8 …" (6 s gap, serial, Pacific day); tests/unit/gemini-config.test.ts :: "AC8 …"; tests/integration/translator-usage.test.ts :: "AC8 …" (cap, concurrency, new day); tests/integration/songs-auto-translation.test.ts :: "AC8 …" (allowed URL only, daily cap end to end) | PASS (T5)                                                                                      |

## Owner decisions (Gate 1, 2026-12-19)

- Approved. Translation starts automatically after ingestion succeeds.
- Add a daily cap on Gemini calls; no per-song opt-out for now.
- Supersede ADR-0004 with a new ADR (do not amend it).
- Order: S-035 → S-037 → S-036.

## Owner decisions (Gate 2, 2026-12-19)

- Plan approved; ADR-0011 accepted.
- Model `gemini-3.8-flash`; daily cap 20 calls per Pacific day, at least 6 s between calls; one corrective re-ask per batch, never a loop; owner retry via `POST /api/songs/[id]/translation`; `repeat-mismatch` also applies to in-session songs.
- Licensing: the owner did not choose to accept the §5b risk, so option B applies: build and test with invented lyrics and a fake Gemini client only; NO real lyric line is sent to Gemini (no live smoke) until the owner records either publisher permission or an explicit risk acceptance here.

## Owner decisions (licensing risk acceptance, 2026-12-22)

- Risk accepted (option 2 of the licensing verdict). The owner accepts sending copyrighted lyric lines to the Gemini API free tier for private study. Google may use them for training and human review, and Google APIs ToS §5b is not strictly met. No publisher permission was obtained.
- Effect: the owner may set `GEMINI_LYRICS_OPT_IN=yes` in their own environment, which enables automatic translation of songs added through the API or the browser.
- Limits: this covers the private v1 only. A public release is still BLOCKED by the licensing verdict and needs a new review.

## Handoffs

### product-owner — 2026-12-19

- Changed: story drafted from the S-034 seed and the owner's verbatim intent.
- How to verify: read the ACs; each names an observable status, reason code or visible song.
- Open issues: see Open questions.

### architect — 2026-12-19

- Changed: `## Plan` written; ADR-0011 proposed (`docs/adr/0011-translation-strategy-gemini-free-tier.md`, supersedes ADR-0004 once accepted; ADR-0004 not edited). Gemini facts verified on Google's docs the same day (sources in the Plan).
- How to verify: each AC maps to a test in §6; the plan reuses `validateTranslation`/`problemsOf`/`translateVerses`, `buildSong`'s core (`assembleSong`), `publishSong` and `markIngestionPublished` instead of re-implementing them.
- Open issues: Gate 2 decisions 1-8; licensing risk acceptance blocks real Gemini calls; `.env.example` is an owner edit.

### qa-engineer (T1) — 2026-12-19

- Changed: tests only, no production code. New: `tests/helpers/gemini-fake.ts`, `tests/fixtures/songs/golden-song.json`, `tests/fixtures/songs/golden-translation.json`, `tests/unit/{song-build,gemini-translator,translator-gate,gemini-config}.test.ts`, `tests/integration/{songs-auto-translation,translator-usage}.test.ts`; `tests/unit/repo-hygiene.test.ts` extended. Lyrics are invented; no test can reach the real Gemini API (every request goes through an injected fake fetch; `tests/helpers/gemini-fake.ts` holds the only key-shaped value, a dummy).
- RED: 115 new tests fail, all because the behavior or module does not exist yet (missing module under `@/server/...`, no Gemini request made, no `producer`, no 409/202 endpoint). Green on purpose: parity test "script path builds the golden song" (guards the T2 move), default `publishSong` unchanged, fixture-sanity tests (canned answers pass/fail today's `problemsOf` for the intended rule).
- Contract assumptions the tests pin (T2-T4 must meet them or raise it): see the typed loaders in `tests/helpers/gemini-fake.ts`. Modules: `@/server/domain/{translation,song-build,glossary}`; `@/server/services/songs/{gemini,gemini-prompt,translator-gate,auto-translation}`; `@/server/repositories/translator-usage`; route `@/app/api/songs/[id]/translation/route`. `assembleSong(source, translation, glossary)` throws `SongNotPublishable` with `.problems: string[]` of `"<ref>: <rule>"` and a message without lyric text. `geminiTranslator({apiKey, model, fetch, now, gate, timeoutMs?})` throws `TranslatorError` (`.reason`, `.notBefore?`, message = reason code, no `cause`); refuses a model outside the allow-list at construction. Gate: `translatorGate.{run, reserveCall, setNotBefore}`, `resetTranslatorGateForTests({gapMs?})`, `GAP_MS = 6000`, `pacificDay`, `nextPacificMidnight`; `reserveCall()` reads the cap from `geminiConfig()` (env) and the day from `new Date()`, checks not-before first. `geminiConfig(env)` returns `{apiKey, model, cap}` or null (no/blank key, cap 0); invalid cap falls back to 20. Repository: `reserveDailyCall(day, cap): boolean`, `getNotBefore()`, `pushNotBefore(until)`, `claimTranslation(videoId, now, staleBefore): number|null`, `finishTranslation(videoId, attempt, reason): boolean`, `publishSong(song, {insertOnly}) -> {written}`. Request wire format: the English lines appear as JSON objects `{"ref":"1","textEn":"…"}` (that key order) inside the request, local indexes starting at 1 per call; the Gemini answer uses the same refs. A thrown `TranslatorError` (non-STOP finishReason, non-JSON, schema mismatch) aborts `translateVerses`: 1 call; validation failures use the one re-ask: 2 calls, the second with only the failed lines and the rule names. A song blocked by not-before or cap still gets claimed so the status shows its reason (`translatorQuotaExceeded` / `translatorDailyCapReached` + `retryAfter`); `retryAfter` only with those two reasons. `POST …/translation`: 401 / 404 `{error:"notFound"}` / 409 `{error:"translatorNotConfigured"}` / 202 `{songId,status,translating:true}` / 200 status answer. Session producer: stored lines carry `producer: "session"`; only Gemini lines carry `translatedAt`. Logs: `[songs-translate] <id> attempt <n>: …`. The tests use `vi.useFakeTimers({toFake:["Date"]})` and `resetTranslatorGateForTests({gapMs:0})`, so the 6 s gap is proven only in the unit test.
- Deviations from the Plan §6: cap/not-before tests are integration (`translator-usage.test.ts`, need MongoDB) not unit; the Gemini timeout test uses an injected `timeoutMs` and real timers.
- How to verify: `corepack pnpm vitest run tests/unit/{song-build,gemini-translator,translator-gate,gemini-config}.test.ts tests/integration/{songs-auto-translation,translator-usage}.test.ts` (all red until T2-T4); full suite: 391 existing tests green; the only other failures are the `.env.example` hygiene tests (existing `SONGS_API_TOKEN` one and the three new `GEMINI_*` ones, owner action).
- Open issues: owner must add `GEMINI_API_KEY=`, `GEMINI_MODEL=`, `GEMINI_DAILY_CALL_CAP=` to `.env.example`; `pnpm typecheck` (tsc) is clean for tests but needs `next typegen` for the 5 pre-existing `PageProps`/`songIngest` errors.

### translation-engineer (T3) — 2026-12-19

- Changed: new `src/server/services/songs/gemini.ts` (`geminiTranslator`, `TranslatorError`), `gemini-prompt.ts` (`PROMPT_VERSION = "songs-v1"`, `systemPrompt(glossary)`, `userPrompt(units, feedback)`, `responseJsonSchema`), `gemini-config.ts` (`geminiConfig(env)`, `ALLOWED_MODELS`, `DEFAULT_MODEL`, `pacificDay`, `nextPacificMidnight`); `faithful-translation` skill now points at ADR-0011 and describes the producers. No real Gemini call was made; only the fake fetch.
- Contract for T4: `tests/unit/gemini-config.test.ts` imports `geminiConfig` from `@/server/services/songs/auto-translation`, so `auto-translation.ts` must re-export it from `./gemini-config`; `translator-gate.ts` must re-export `pacificDay` and `nextPacificMidnight` from `./gemini-config` (do not reimplement). The adapter calls `gate.run(...)` then `gate.reserveCall()` once per request (failed calls count), `gate.setNotBefore(until)` on 429/503 (never on 403/timeout). `TranslatorError` carries `.reason` and optional `.notBefore`; the message is the reason code, no `cause`. Reasons produced: 429 -> `translatorQuotaExceeded` (wait = max of `RetryInfo.retryDelay`/`Retry-After`, 60 s if none, next Pacific midnight if daily quota; never shorter than asked), reserve refused -> its `reason` + `retryAfter` as `notBefore`, 503 -> `translatorUnavailable` + 60 s, other non-2xx/network/timeout (default 60 s) -> `translatorUnavailable`, non-JSON/schema/no candidate/`finishReason` other than `STOP` -> `translationInvalid`. The returned `model` is the configured id; usage `costUsd: 0`. `geminiTranslator` throws at construction for a model outside the allow-list. Glossary: optional `glossary` option, else lazily `import("@/server/domain/glossary").loadGlossary()` (T2 module; dynamic so a missing module does not break import). Answer refs are mapped from local indexes back to the caller's refs; unknown refs pass through and fail the shared validators.
- How to verify: `corepack pnpm vitest run tests/unit/gemini-translator.test.ts tests/unit/gemini-config.test.ts`. T2's `@/server/domain/glossary` and T4's `auto-translation.ts` did not exist while I worked; I ran both files green (48/48) with a scratch config outside the repo that aliased those two modules (glossary stub, re-export of `geminiConfig`).
- Open issues: `tsc` reports `Cannot find module '@/server/domain/glossary'` in `gemini.ts` until T2 lands; no other errors from these files.

### backend-dev (T2) — 2026-12-19

- Changed: moves with parity, no new behavior except `repeat-mismatch`, `producer` and insert-only publish. New: `src/server/domain/translation.ts` (`validateTranslation`, `problemsOf`, `translateVerses`, `Ask`, `Usage`, `Translation`, `GlossaryEntry`, `Unit`), `src/server/domain/song-build.ts` (`lineVerses`, `SongNotPublishable` with `.problems`, `assembleSong`), `src/server/domain/glossary.ts` (`Glossary`, `loadGlossary`). `scripts/content/lib/translation.ts` and `translate.ts` are now re-exports; `scripts/content/lib/songs.ts` re-exports `Glossary`/`lineVerses` and `buildSong` = load files + `assembleSong`. `src/schemas/songs.ts`: `SongTranslation` (`producer` default `"session"`, optional `translatedAt`). `src/schemas/content.ts`: `Verse.translation` gains optional `producer` and `translatedAt`. `src/server/repositories/songs.ts`: `publishSong(song, { insertOnly })` returns `{ written }` (insert-only = upsert with everything in `$setOnInsert`; E11000 race reads as `written: false`); default path unchanged.
- Decisions: (1) `loadGlossary()` imports `scripts/content/glossary.json` statically from `src/` (no fallback move); vitest/tsx accept it, **Turbopack/`next build` not yet exercised** because nothing under `src/app` imports it until T4: T4 must run `next build` (or `next dev` hit) and use the Plan §1 fallback if refused. (2) `scripts/content/lib/songs.ts` keeps its own chapter-style `TranslationFile` (the Bible `cli.ts` `build` still parses chapters with it, so Bible verses do not gain `producer`); songs use `SongTranslation`. Plan §1 said `TranslationFile = SongTranslation`; this avoids a Bible-side change. (3) `repeat-mismatch` reuses `repeatsOnce().spread` from `domain/lrc.ts` (expected translation = the first occurrence's) instead of re-implementing the line-equality rule; it flags later repeats whose `textEs` or `phrasePairs` differ. (4) `Unit` is structurally identical to `SourceVerse`, so the Bible code type-checks unchanged.
- No contract change vs the Plan or T1 assumptions.
- Tests: T2-area green (song-build incl. parity, glossary, `insertOnly` and default `publishSong`, pipeline, content, song-publish, song-ingest-parity: 60 passed). No test edited. Still failing, all T3/T4/owner: translator-gate, gemini-config, translator-usage, songs-auto-translation (incl. its AC2 integration test, which needs the auto step), `.env.example` hygiene (owner). `pnpm typecheck` clean, `pnpm lint` 0 errors (2 pre-existing warnings in `cli.ts`).

### backend-dev (T4) — 2026-12-19

- Changed: new `src/server/services/songs/translator-gate.ts` (serial queue, `GAP_MS` 6 s measured from the end of the previous call, `reserveCall`, extra read-only `check()`, `setNotBefore`, `resetTranslatorGateForTests`, re-exports `pacificDay`/`nextPacificMidnight`), `auto-translation.ts` (`runAutoTranslation`, `requestTranslation`, re-exports `geminiConfig`), `status.ts` (`answerOf`/`getIngestionStatus` moved out of `ingestion.ts` to avoid an import cycle; `ingestion.ts` re-exports `getIngestionStatus` and `STALE_AFTER_MS`), `src/server/repositories/translator-usage.ts` (`reserveDailyCall`, `getDailyCalls`, `getNotBefore`, `pushNotBefore`), route `src/app/api/songs/[id]/translation/route.ts`. Edited: `ingestion.ts` (hook after `finishAttempt`, same `after()` job), `repositories/song-ingestions.ts` (`claimTranslation`, `finishTranslation`, `translation` in the status projection, `markIngestionPublished` unsets `translation`), `schemas/songs.ts` (`SongTranslationReason`, `IngestionTranslation`, `SongIngestion.translation`, `SongStatusAnswer` + `translating`/`retryAfter`, `TranslatorUsage`), `db/collections.ts` (`translatorUsage`), `docs/architecture.md`. No new index (all by `_id`). No real Gemini call; tests use the fake fetch.
- Decisions: (1) `check()` on the gate is read-only and lets the endpoint answer 200 with reason and `retryAfter` before claiming, and lets the auto step stop before queueing behind the 6 s gap. (2) `retryAfter` in status: quota reason reads the global not-before, cap reason is the Pacific midnight after the attempt; both only when still in the future. (3) A `running` attempt older than 10 minutes reads as `reason: translationInterrupted`. (4) Unexpected errors after a claim finish the attempt as `translatorUnavailable` and log only the error name. (5) 404 is decided before 409 (an unknown id with no key is 404).
- Build: `next build` (Turbopack) passes with the static `scripts/content/glossary.json` import from `src`; the Plan §1 fallback was not needed. `.next` deleted afterwards.
- Contract changes: none vs the Plan or the T1 tests; no test edited.
- Tests: whole suite 502 passed, 4 failed: the `.env.example` hygiene tests (`SONGS_API_TOKEN`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_DAILY_CALL_CAP`; owner action). `pnpm typecheck` clean, `pnpm lint` 0 errors (2 pre-existing warnings in `cli.ts`).
- Open issues: owner edits `.env.example`; T5 QA pass and log-privacy sweep; no live smoke until the owner records the licensing decision.

### backend-dev (fix loop 1) — 2026-12-19

- Changed: (A) licensing option B enforced in code: `geminiConfig()` returns null unless `GEMINI_LYRICS_OPT_IN` is exactly `yes` (case-sensitive), so a key alone sends nothing and the endpoint answers 409 `translatorNotConfigured`; documented in `docs/architecture.md` and the faithful-translation skill. (B) `gemini.ts` pushes the global not-before only for Google 429/503; a daily-cap refusal still throws `TranslatorError(reason, retryAfter)` but does not move it, so later songs read `translatorDailyCapReached` and raising the cap the same day takes effect. (C) `gemini.ts` reads the whole body inside `call()` before clearing the timeout. (D) `reserveDailyCall` returns false for `cap <= 0`. (E) `auto-translation.ts`: a vanished pending source ends the attempt as `translationInterrupted` (never left `running`) with its own log line `nothing published, source gone`. (F) front matter ADR-0011 marked Accepted.
- Tests: existing tests that set the key now also set the opt-in; new tests for each item (opt-in matrix, cap mid-song, never-ending 200/429 body, cap <= 0, source gone); `.env.example` hygiene test for `GEMINI_LYRICS_OPT_IN`.
- Open issues (owner): add `GEMINI_LYRICS_OPT_IN=` to `.env.example` (no value) and keep it unset until the licensing decision is recorded under `## Owner decisions`.

## Review

(code-reviewer, 2026-12-19) Branch `story/S-035-songs-gemini-translation`, `git diff main...HEAD` (6 commits, 2bfaf08..e3f4706).

**Verdict: APPROVE**

Evidence run by the reviewer (Node 24.24.0 per `.nvmrc`): `vitest run` 502 passed / 4 failed (only the `.env.example` hygiene tests: `SONGS_API_TOKEN`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_DAILY_CALL_CAP`, owner action); `next typegen && tsc --noEmit` exit 0; `eslint` 0 errors, 2 pre-existing warnings in `scripts/content/cli.ts`. Under the shell's default Node 20 the suite reports fewer tests (the Vitest reporter needs `Map.groupBy`); use Node 24.

Checked and correct:

- Route `POST /api/songs/[id]/translation` checks the token before anything else (`route.ts:29`), then 404 / 409 / 202 / 200 as planned; errors log only `error.name`.
- `claimTranslation` / `finishTranslation` (`song-ingestions.ts`) are single atomic updates; attempt numbers + 10-minute stale rule; an old attempt cannot overwrite a newer one; failed ingestions are never claimed.
- No double translation or overwrite: the claim gates the Gemini call; publishing is `publishSong(song, { insertOnly: true })` with every field in `$setOnInsert` and E11000 read as `written: false`; the default publish path is unchanged.
- Gate: serial queue with a 6 s gap from the end of the previous call; daily cap reserved atomically before each request (failed calls and the re-ask count); `pushNotBefore` uses `$max` (never earlier); `pacificDay` / `nextPacificMidnight` correct across DST (unit-tested).
- Kill switch: `geminiConfig()` is null for an unset/empty/blank key or cap 0 and returns before any write or fetch; the status answer deep-equals S-034's.
- G1 key only in `x-goog-api-key`; G3 only `{ ref, textEn }` under local indexes, and the corrective feedback is remapped to local indexes too (`gemini.ts` `toLocal`), so the video id never leaves; G5/AC6 no lyric, Spanish, key or body in logs, errors, answers or `song_ingestions` (`TranslatorError` message = reason code, no `cause`); G11 any `finishReason` other than `STOP` → `translationInvalid`, no workaround.
- One corrective re-ask per batch through the reused `translateVerses`; a thrown `TranslatorError` aborts it (1 call).
- Reuse, not re-implementation: `validateTranslation` / `problemsOf` / `translateVerses` moved verbatim to `src/server/domain/translation.ts` with re-exports; `assembleSong` is the old `buildSong` core; `repeat-mismatch` reuses `repeatsOnce().spread`; `publishSong` and `markIngestionPublished` reused. The rule also applies to the in-session path (`buildSong` → `assembleSong`), as decided at Gate 2.
- The static glossary import in `src/server/domain/glossary.ts` builds under Turbopack (T4 ran `next build`); one source file, no copy.
- Tests: every AC has meaningful assertions (call counts, stored docs, status bodies, log/answer/record leak sweeps); only an injected fake fetch; invented lyrics; deterministic (fake Date, gap 0 except the dedicated gap test).
- Commit 28ce261 restores the `song-ingest` dispatch: on `main`, `scripts/content/cli.ts:350` calls an undefined `songIngest` (lost in the S-034 merge); the fix calls the imported `ingestSongToFile`. Correct, separate commit with `Refs: S-034`.

Findings:

1. **minor**: `src/server/services/songs/gemini.ts:185` (with `fail` at `:146`) and `src/server/services/songs/translator-gate.ts:42`. A daily-cap refusal from `reserveCall` becomes a **global not-before**: `fail(reserved.reason, reserved.retryAfter)` calls `gate.setNotBefore(next Pacific midnight)`. Effects: (a) every later song that day reads `translatorQuotaExceeded` instead of `translatorDailyCapReached`, because `blocked()` labels any future not-before as quota; (b) raising `GEMINI_DAILY_CALL_CAP` the same day has no effect until midnight. The same mislabel follows a 503 (not-before +60 s → the next song reads `translatorQuotaExceeded` with a `retryAfter`). Only reachable when the cap is hit mid-song; the AC8 test exhausts it exactly at a song boundary, so it does not catch this. Fix: in `gemini.ts`, push the not-before only for 429/503 responses, not for a `reserveCall` refusal (still throw `TranslatorError(reason, retryAfter)`); optionally store the cause with the not-before doc so `blocked()` can report `translatorUnavailable` after a 503. Add an integration test: cap 1 + broken first answer → re-ask refused → a second song reads `translatorDailyCapReached`.
2. **minor**: `src/server/services/songs/gemini.ts:159` / `:178` vs `:116` and `:220`. The 60 s timeout is cleared as soon as the headers arrive; `response.text()` (429 body and success body) is not bounded. A stalled body would hang inside `gate.run`, and since the queue is process-wide every later translation in that process would wait forever (the record recovers through the 10-minute stale rule; the queue does not). Fix: clear the timer only after the body has been read (read the text inside `call()` and return `{ status, headers, text }`), and add a unit test with a body stream that never ends.
3. **nit**: `src/server/repositories/translator-usage.ts:12`. `reserveDailyCall(day, cap)` with `cap <= 0` returns `true` on the first call of a day (the upsert inserts `calls: 1`; `$lt` is not copied into the new doc). Unreachable today because `geminiConfig()` is null for cap 0, but `translatorGate.reserveCall` falls back to `cap ?? 0` when the config is null (`translator-gate.ts:68`). Fix: `if (cap <= 0) return false;` at the top.
4. **nit**: `src/server/services/songs/auto-translation.ts:63` and `:48`. When the pending source is gone but no song was published (record deleted or changed), the attempt stays `running` and the log says `published`. Fix: return a distinct outcome (log `nothing to do`) and leave it to the stale rule, or finish it explicitly.
5. **nit**: story front matter, line 9: the comment still says "ADR-0011 (Proposed)"; the ADR is `Accepted` (Gate 2). Update the comment.

Not code defects (owner items):

- `.env.example` must name `GEMINI_API_KEY=`, `GEMINI_MODEL=`, `GEMINI_DAILY_CALL_CAP=` (and `SONGS_API_TOKEN=` from S-034) with no values; the 4 hygiene tests stay red until then (DoD blocker, not a review blocker).
- Licensing option B stands: no real lyric line may be sent to Gemini (no live smoke) until the owner records publisher permission or an explicit risk acceptance under `## Owner decisions`. Nothing in the branch makes a real call.
- Storage: `translation` sub-doc ≈ 0.15 KB per waiting song (removed on publish), `translator_usage` ≈ 60 B/day; all lookups by `_id`, so no new index is needed in `scripts/db/ensure-indexes.ts`.

### Re-review (loop 1) (code-reviewer, 2026-12-19)

Scope: `git diff a7bc273..HEAD` (commit aab51da) plus the code it touches.

**Verdict: APPROVE**

Evidence (Node 24.24.0): `vitest run` 519 passed / 5 failed, all in `tests/unit/repo-hygiene.test.ts` (`.env.example` must name `SONGS_API_TOKEN`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_DAILY_CALL_CAP`, `GEMINI_LYRICS_OPT_IN`; owner action); `corepack pnpm typecheck` clean; `corepack pnpm lint` 0 errors, the same 2 pre-existing warnings in `scripts/content/cli.ts`; Prettier clean on every changed file under `src`/`tests`.

Earlier findings:

1. Resolved. `gemini.ts` `fail(reason, notBefore, wait)` pushes the global not-before only when `wait` is true, and only the 429 and 503 branches pass it; the `reserveCall` refusal (`gemini.ts:197`) still throws `TranslatorError(reason, retryAfter)` without moving it. Tests: unit "a daily-cap refusal does not move the global not-before"; integration "a cap hit in the middle of a song ...": the second song reads `translatorDailyCapReached` with the next Pacific midnight, and raising the cap the same day gives 202 and publishes. The optional part (a 503's +60 s not-before still reads as `translatorQuotaExceeded` in `status.ts:30` / `translator-gate.ts:42`) was not done; see new finding 6.
2. Resolved. `call()` returns `{ status, ok, retryAfter, text }` with the body read before the `finally` clears the timer; an abort during the body read lands in the same `catch` and gives `translatorUnavailable`. `quotaWait` and the success path parse `reply.text`. Tests: a 200 and a 429 whose body never ends both stop at the 40 ms timeout with 1 call.
3. Resolved. `reserveDailyCall` returns false for `cap <= 0` before any write; tests for 0 and -1.
4. Resolved. A missing pending source returns `SOURCE_GONE`; the attempt ends as `translationInterrupted` (no-op when the song was published meanwhile, since `markIngestionPublished` unsets `translation`) and logs `nothing published, source gone`. Integration test checks no call, no song, `state: failed`, and no "published" log.
5. Resolved. Front matter says "ADR-0011 (Accepted)".

Licensing opt-in (new in this loop): `geminiConfig()` returns null unless `GEMINI_LYRICS_OPT_IN === "yes"`, checked before the key, so the automatic step and the endpoint (409 `translatorNotConfigured`) send nothing without it; `translatorGate.reserveCall` falls back to cap 0, which now refuses (fix 3). Unit matrix (missing, empty, `no`, `YES`, `true`, ` yes `) and integration AC5 cases (missing, `no`, `YES`) prove zero Gemini requests. Documented in `docs/architecture.md` and the faithful-translation skill. Matches the Gate 2 decision (option B) and the licensing re-check above. No regression: every test that needs the translator now sets the opt-in, and no assertion was weakened.

New findings:

6. **nit**: `src/server/services/songs/status.ts:30` and `translator-gate.ts:42`. After a Google 503 the 60 s not-before is still reported to later songs as `translatorQuotaExceeded` with a `retryAfter`. Harmless (the wait is real and short) but the label is wrong. Fix (follow-up): store the cause with the not-before doc and report `translatorUnavailable` for a 503 wait.
7. **nit**: `src/server/services/songs/auto-translation.ts:57`. When the source disappears because a session published the song meanwhile, the log says `nothing published, source gone`, which is true for this attempt but reads like a loss. Optional: word it `nothing to do, source gone`.

Owner items unchanged: add `GEMINI_LYRICS_OPT_IN=` (no value) with the other names to `.env.example`; keep the opt-in unset until the licensing decision is recorded under `## Owner decisions`. No storage or index change in this loop.

### orchestrator — 2026-12-19
- Loop-1 re-review nits 6 (503 wait labelled `translatorQuotaExceeded`) and 7 (log wording when a session published meanwhile) left as follow-ups; nit 7's wording is asserted by the AC test, so changing it needs a test change.
- All verdicts pass (code-reviewer APPROVE, licensing PASS); QA BLOCKED only on the owner's `.env.example` names.

## QA

(qa-engineer, T5, 2026-12-19) Verdict: **BLOCKED** (not FAIL). Every AC is proven by a passing automated test except the `.env.example` part of AC6 (and S-034 AC12), which needs the owner edit that agents may not make. No product defect found. Changes: story file only (Test map statuses, this section); no production code.

Commands (worktree `bible-melody-S-035`, Node 24):

| Command                                         | Observed result                                                                                                                                                                                                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `corepack pnpm typecheck`                       | clean (`next typegen && tsc --noEmit`, no errors)                                                                                                                                                                                                      |
| `corepack pnpm lint`                            | 0 errors, 2 pre-existing warnings in `scripts/content/cli.ts` (`parseLrc`, `pairs` unused)                                                                                                                                                             |
| `corepack pnpm test`                            | 502 passed, 4 failed (506); 33 of 34 files green. The 4 failures are the expected repo-hygiene tests: S-034 AC12 `SONGS_API_TOKEN=`, S-035 AC6 `GEMINI_API_KEY=`, `GEMINI_MODEL=`, `GEMINI_DAILY_CALL_CAP=` missing from `.env.example` (owner action) |
| `corepack pnpm e2e` (`next build` + Playwright) | 15 passed, 1 skipped (`audio-remote.live`, `@live`, opt-in network test)                                                                                                                                                                               |

E2E isolation (checked before running): `tests/e2e/server.ts` overrides `MONGODB_URI` with `mongodb-memory-server` and `MONGODB_DB=e2e`, so Atlas is unreachable; the worktree has no `.env*` file other than `.env.example`; the shell has no `GEMINI_*`, `SONGS_API_TOKEN` or `MONGODB_*` variables; no e2e spec calls `/api/songs` or the translation route, and `E2E_LIVE` was unset. With no key, `geminiConfig()` is null, so no request to Google is possible. Integration/unit tests only use the injected fake fetch (`tests/helpers/gemini-fake.ts`). The real Gemini API was never called.

AC coverage (all green in the full run; names in `## Test map`): AC1, AC2 (incl. golden parity), AC3, AC4, AC5 (S-034 `songs-api` suite unchanged and green), AC7, AC8 pass. AC6: all behavior tests pass (logs, answers, records, header-only key, G3 body, no Google key in tracked files); only the three `.env.example` names tests fail (owner action).

Log-privacy sweep (read of `src` plus the AC6 console-spy tests): every log in the translation path is `[songs-translate] <id> attempt <n>: <reason|outcome>` or `error.name` only (`auto-translation.ts` 35/46/52/115, route 24); the config warning does not print the value (`gemini-config.ts` 33); `ingestion.ts` logs only status/reason. The key appears only as the `x-goog-api-key` header (`gemini.ts` 163), no `?key=`; the only host is `generativelanguage.googleapis.com`. No log, answer, error message or stored record carries lyrics, Spanish, the key or Google's raw answer. No leaks found.

Edge cases from the criteria covered by tests: invalid JSON, missing line, bad reconstruction, wrong glossary term, `MAX_TOKENS`/`RECITATION`; 429 with RetryInfo, bare, daily; 503, 403, network, timeout; no key (unset, empty, blank, cap 0); concurrent POSTs; running, stale-running, published-never-overwritten; daily cap and Pacific-day rollover; 6 s gap (unit).

Not verified (by design, owner decision Gate 2): any live Gemini call or live smoke; free-tier RPD/RPM and billing-free project (owner actions); licensing risk acceptance is not recorded, so no real call is allowed.

To reach PASS: owner adds `GEMINI_API_KEY=`, `GEMINI_MODEL=`, `GEMINI_DAILY_CALL_CAP=` (and `SONGS_API_TOKEN=`) with no values to `.env.example`, then rerun `corepack pnpm vitest run tests/unit/repo-hygiene.test.ts` (expect 0 failures). No other change needed.
