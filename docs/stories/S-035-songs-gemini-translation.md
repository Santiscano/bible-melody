---
id: S-035
title: "Songs API: automatic EN→ES translation with the Gemini free tier"
type: feature
status: approved
size: L
epic: Songs
depends_on: [S-034]
adrs: [ADR-0004, ADR-0010]   # ADR-0004 must be amended or superseded at /plan-story
needs: [architect, licensing-guardian, translation-engineer]
created_at: 2026-12-19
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
(architect)

## Licensing
(licensing-guardian)

## Test map
| AC | Test | Status |
|----|------|--------|

## Owner decisions (Gate 1, 2026-12-19)
- Approved. Translation starts automatically after ingestion succeeds.
- Add a daily cap on Gemini calls; no per-song opt-out for now.
- Supersede ADR-0004 with a new ADR (do not amend it).
- Order: S-035 → S-037 → S-036.

## Handoffs
### product-owner — 2026-12-19
- Changed: story drafted from the S-034 seed and the owner's verbatim intent.
- How to verify: read the ACs; each names an observable status, reason code or visible song.
- Open issues: see Open questions.

## Review
(code-reviewer)

## QA
(qa-engineer)
