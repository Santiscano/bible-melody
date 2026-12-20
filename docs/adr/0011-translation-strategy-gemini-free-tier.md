# ADR-0011: Spanish mirror translation: in-session and Gemini free tier behind one translator port

- **Status:** Accepted (owner, Gate 2 of S-035, 2026-12-19)
- **Date:** 2026-12-19
- **Deciders:** Owner (human), proposed by `architect`
- **Related stories:** S-035 (this decision), S-034 / ADR-0010 (songs ingestion API), S-016 (translation review), S-018 (hosting)
- **Supersedes:** ADR-0004 (Spanish mirror translation strategy). When the owner accepts this ADR, ADR-0004's status
  line becomes "Superseded by ADR-0011". ADR-0004 is not edited by this proposal.

## Context
- The Spanish line is a **faithful mirror of the exact English shown** (CLAUDE.md golden rule 5). The rules
  of ADR-0004 stay valid: translate only what is written, keep every clause, glossary forms, phrase pairs that
  rebuild the English and the Spanish, length ratio, no explanations; every translation starts `reviewed=false`.
- ADR-0004 names the **Claude API** as primary translator. The owner decided on 2026-12-17 not to pay for any
  API: in practice Claude writes `translation.json` inside a Claude Code session and the scripts check and
  publish it. The Claude API adapter (`scripts/content/lib/claude.ts`) exists but is not used.
- S-034 / ADR-0010 added `POST /api/songs`: a song waits in `pendingTranslation` until the owner translates it in a
  session. S-035 wants the song translated automatically with the **Gemini API free tier** right after ingestion,
  and the in-session path kept as the fallback with the same stored result.
- Constraints: solo developer, personal and free app, single Next.js app + MongoDB Atlas free cluster (ADR-0008),
  no paid API ever, no billing linked to the key. Lyrics are copyrighted and private (ADR-0006, S-011 L1-L5).
  Bible chapters stay on the in-session path (out of scope of S-035).
- Gemini facts, checked 2026-12-19 (primary sources; `ai.google.dev/gemini-api/docs/*` redirects to
  `aistudio.google.com/docs/*`):
  - Models (https://aistudio.google.com/docs/models): `gemini-3.8-flash` (Stable, "previous-generation Flash"),
    `gemini-3.6-flash` (Stable), `gemini-3.5-flash-lite` (Stable), `gemini-3.1-flash-lite` (Stable),
    `gemini-3-flash-preview` (Preview). No shutdown date listed for these.
  - Pricing (https://aistudio.google.com/docs/pricing): all of those have a free tier; free tier
    "Content used to improve our products" = **Yes**; paid tier = No.
  - Rate limits (https://aistudio.google.com/docs/rate-limits): the page does **not** publish free-tier
    RPM/TPM/RPD for Flash or Flash-Lite text models; they "can be viewed in Google AI Studio" and are not
    guaranteed. "Requests per day (RPD) quotas reset at midnight Pacific time."
  - Errors (https://aistudio.google.com/docs/api-errors): 429 `rate_limit_exceeded` (per minute),
    `quota_exceeded` (daily), `too_many_requests`; 503 `service_unavailable`; 400 `failed_precondition`
    ("Verify project billing status"); 403 `permission_denied`. The page does **not** say whether a 429 carries
    `RetryInfo.retryDelay` or a `Retry-After` header. Troubleshooting
    (https://aistudio.google.com/docs/troubleshooting): billing/verification problems appear as 403; linking a
    billing account moves the project to the paid tier.
  - Endpoints: the docs now lead with the Interactions API (`POST /v1beta/interactions`), which **stores every
    interaction by default** (`store=true`, free tier retention 1 day; `store=false` opts out) and whose
    non-streaming REST response shape is not documented on the pages read
    (https://aistudio.google.com/docs/interactions-overview.md.txt). `generateContent` is "considered legacy" but
    "remains fully supported" (same page). Its reference
    (https://aistudio.google.com/api-reference/generate-content) documents `POST /v1beta/models/{model}:generateContent`,
    `generationConfig.responseMimeType: "application/json"` with `responseJsonSchema`, and the response
    `candidates[].content.parts[].text`, `finishReason` (`STOP`, `MAX_TOKENS`), `usageMetadata`.
  - Structured output (https://aistudio.google.com/docs/structured-output): JSON Schema subset; `minItems` /
    `maxItems` enforced; `minLength`, `maxLength`, `uniqueItems` and others are stripped, so the app must
    validate everything itself.
  - API key header: `x-goog-api-key` (all REST examples).

## Options considered

### Option A — Keep ADR-0004 as is (Claude API primary), only in-session in practice
- Pros: nothing to build.
- Cons: the ADR describes a path the owner refuses to pay for; S-035 cannot be built; API-added songs always need a session.

### Option B — Translator port with two producers: in-session (files) and Gemini free tier (server), one validator set
- Pros: free; the song is published without a session when the free quota allows it; both producers end in the same
  `SongTranslation` shape and the same `assembleSong` checks, so the stored song is identical in shape; the
  in-session procedure stays the fallback unchanged; no new dependency (REST with `fetch`).
- Cons: lyrics go to a third party whose free tier may use them to improve products (licensing ruling needed);
  quota is unknown in advance and may change; Gemini output quality must be held by validators only.

### Option C — Machine translation API free tiers (DeepL Free, Google Cloud Translation)
- Pros: predictable monthly character quotas.
- Cons: no phrase pairs (the Reader's highlighting needs them), no glossary control in the same shape, a second
  key and account; DeepL Free and Cloud Translation need a card on file for sign-up, which is close to "billing linked".

### Sub-decision — how to call Gemini
- **REST `generateContent` with `fetch`** (chosen): documented response shape, no stored interaction object, no new
  dependency, easy to fake in tests with an injected `fetch`.
- Interactions API with `fetch` and `store: false`: the recommended surface, but its REST response shape is not
  documented on the pages read; revisit if `generateContent` is ever announced for shutdown.
- Official SDK (`@google/genai`): typed, but a new runtime dependency for one POST, and harder to keep logs free
  of payloads (SDK errors may carry the body). Rejected for now.

## Decision
We choose **Option B**, because it is the only option that is free, keeps phrase pairs and the glossary, and lets
an API-added song reach Canciones without a session while the in-session path stays the fallback with the same result.

- **Translator port.** The existing `Ask` contract (`(lines, feedback) → { translations, model, usage }`) moves to
  `src/server/domain/translation.ts` with the validators (`validateTranslation`, `problemsOf`) and `translateVerses`
  (parts of 30 units, one corrective re-ask for broken units, never more). Adapters: `geminiTranslator`
  (server, new), `claudeTranslator` (script, kept but unused). The in-session producer is Claude writing
  `translation.json`. Both producers yield one `SongTranslation` (`method`, `model`, `promptVersion`,
  `producer: "session" | "gemini"`, `verses`), and one function `assembleSong(source, translation, glossary)` checks
  and builds the `Song` for both. `producer` is stored on every lyric line's `translation`; absent means `session`
  (older songs, no backfill).
- **Model:** `gemini-3.8-flash` by default; `GEMINI_MODEL` may select only an allow-listed free-tier model
  (`gemini-3.8-flash`, `gemini-3.5-flash-lite`). Host fixed to `generativelanguage.googleapis.com`,
  only `models/{model}:generateContent`, key only in the `x-goog-api-key` header, read from `GEMINI_API_KEY`.
- **Prompt:** a versioned lyrics prompt (`songs-v1`) derived from the `faithful-translation` skill + glossary,
  owned by `translation-engineer`; JSON output `{ lines: [{ ref, textEs, phrasePairs: [{ en, es }] }] }` via
  `responseJsonSchema`, parsed with Zod; the stored record keeps `model` and `promptVersion`.
- **Free tier only, bounded use:** one Gemini call at a time per process, at least 6 s apart; a **daily cap** of
  calls (`GEMINI_DAILY_CALL_CAP`, default 20, counted per Pacific-time day in MongoDB `translator_usage`, reserved
  atomically before each call; 0 turns automatic translation off); a **global not-before** stored in
  `translator_usage` after any 429/503: the provider's `RetryInfo.retryDelay` or `Retry-After` when present, else
  60 s, or the next Pacific midnight when the error says the daily quota is exhausted. No retry loop: a quota
  error ends the attempt; a later attempt is owner-triggered.
- **Failures keep the song waiting:** anything that is not a fully valid song leaves it `pendingTranslation` with a
  reason code (`translationInvalid`, `translatorQuotaExceeded`, `translatorUnavailable`, `translatorDailyCapReached`,
  `translationInterrupted`); the in-session procedure (`song-pull` → session → `song-check` → `song-publish`)
  works as before.
- **Publishing from the server** reuses the script's functions moved to `src/server`: `assembleSong` +
  `publishSong(song, { insertOnly: true })` + `markIngestionPublished`. Insert-only never overwrites a song that a
  session published meanwhile.
- **Provenance:** each Gemini line stores `producer: "gemini"`, `model`, `promptVersion`, `translatedAt`, `method: "llm"`, `reviewed: false`.
- **Privacy:** only the unique lyric lines of the one song being translated are sent, only to Gemini, keyed by local
  line indexes (no title, artist, video id or database id in the request). Logs and
  answers carry song id, status, HTTP status code and reason code only; never lyrics, Spanish, the key or
  Google's body.
- **Billing:** the key must belong to a Google project with no billing account linked (owner procedure). The app
  cannot see billing; the daily cap is the hard bound on calls if billing were ever linked by mistake.

## Consequences
- Positive: API-added songs publish without a session when quota allows; one validator set and one stored shape
  for both producers; no new dependency, runtime or service; Bible chapters unchanged.
- Negative / risks: lyrics are disclosed to Google on a tier that may use them to improve products and allow human
  review (licensing-guardian rules on it; public release needs a new verdict); free-tier limits are not published
  and may change; `generateContent` is labelled legacy; the 429 body shape is not documented (the not-before
  falls back to safe defaults); Gemini output that breaks the validators simply falls back to the session.
- Harder: a second translator to keep within the faithful-mirror rules; prompt changes need a new `promptVersion`.
- The Claude API option of ADR-0004 is no longer a planned path (adapter kept, unused). The DeepL / Google
  Translate cross-check of ADR-0004 stays out of scope.
- Follow-up: S-016 (owner review/fix of translations, now with `producer` to filter Gemini lines); S-018 (hosting:
  `after()` duration with Gemini latency, key storage); a licensing re-check before any public release.
- `docs/architecture.md` updated in the S-035 PR.

## Verification
- S-035 tests AC1-AC8 pass with a fake `fetch` (no real Gemini call in tests).
- Owner live check after merge: three real songs through `POST /api/songs`; at least two publish automatically;
  owner judges ≥ 95% of their lines faithful (same bar as ADR-0004); zero lyric text in the server log.
- Revisit when: Google announces a `generateContent` shutdown, the free tier for the chosen model changes or
  disappears, more than one in three songs fall back to the session, or before any public release.
