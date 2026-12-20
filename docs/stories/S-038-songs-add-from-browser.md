---
id: S-038
title: "Songs: add a song from the browser and follow it until it is published"
type: feature
status: approved
size: M
epic: Songs
depends_on: [S-034, S-035]
adrs: [ADR-0006, ADR-0010, ADR-0011]
needs: [architect]   # licensing-guardian only if the answer to the access question below changes who may trigger ingestion
created_at: 2026-12-19
---

# S-038 — Songs: add a song from the browser and follow it until it is published

## User story
As a learner (the owner), I want a page in the app where I paste a YouTube link and an LRCLIB entry, and watch the song go from ingestion to translation to published, so that I can add a song with the complete flow from the browser, without any HTTP client or token.

## Context
- Owner's idea (verbatim): "crea una nueva historia donde desde el frontend se consuma la api de agregar canciones desde api, asi puedo tener el flujo completo desde el frontend."
- Today a song is added only by an authenticated request (`POST /api/songs`, bearer token, S-034). Progress is read with `GET /api/songs/[id]` (`pendingTranslation`, `translating`, `retryAfter`, reason codes) and translation is retried with `POST /api/songs/[id]/translation` (S-035). Nothing in the learner UI uses them.
- The page only drives those same capabilities; it adds no new way to get lyrics or Spanish. Same sources, same checks, same provenance, same duplicate rules.
- The song's final destination is the existing song page; the flow ends there.
- Method fit: adding content and waiting for it; no cards, stages or scheduling, no grammar or vocabulary features. `learning-designer` is not needed.
- Spanish UI copy (all learner-facing text is Spanish). Copy below is described, not final wording.

## Acceptance criteria

AC1 — Add a song (happy path)
Given the owner is on the "Agregar canción" page
When they enter a valid YouTube link and a valid LRCLIB entry and send the form
Then the page shows a progress state ("Buscando la letra…") without reloading
And the song is created once, exactly as the API does it (`pendingTranslation` when lyrics are in)

AC2 — Optional fields
Given the form
When the owner also fills the optional title, artist or lyrics offset (within the limits the API accepts)
Then they are sent along and the song keeps them
And leaving them empty is valid

AC3 — Progress through translation to published
Given a song was accepted and is ingesting or translating
When the page follows its status
Then it shows one clear step at a time in Spanish (for example "Buscando la letra", "Traduciendo al español", "Lista")
And when the status becomes `published` it shows a link "Abrir canción" to that song's page
And no lyric or Spanish text is shown on this page before publishing

AC4 — Validation errors (negative)
Given an invalid YouTube link (other host, no video id) or a missing or non-positive LRCLIB id, or an offset out of range
When the owner sends the form
Then the field with the problem is marked with a short Spanish message ("Pega un enlace de YouTube válido")
And nothing is stored and no request is made to YouTube or LRCLIB

AC5 — Failure reasons in Spanish (negative)
Given the status ends `failed` with a reason (`lyricsNotFound`, `lyricsUnavailable`, `videoUnavailable`, `interrupted`, `internalError`)
When the page shows the result
Then it shows a plain Spanish message per reason (for example "No encontramos la letra con ese ID de LRCLIB", "LRCLIB está ocupado, intenta más tarde", "El video no está disponible")
And it offers "Intentar de nuevo" with the same data, where retrying is allowed by the API
And no raw error, stack or provider text is shown

AC6 — Translation waiting, quota and retry
Given the song is `pendingTranslation` with a translation reason (`translationInvalid`, `translatorQuotaExceeded`, `translatorUnavailable`, `translatorDailyCapReached`, `translationInterrupted`) or with no automatic translator configured
When the page shows it
Then it says in Spanish that the song waits for its traducción and why in one line
And with `retryAfter` it shows when a new attempt is possible and keeps the retry action disabled until then
And otherwise it offers "Reintentar traducción", which asks for one new attempt and returns to the progress state
And the page never retries in a loop by itself

AC7 — Duplicate song
Given a song for the same YouTube video already exists (any state but `failed`)
When the owner sends the form
Then the page does not create another one and shows that song's current state (or its "Abrir canción" link if published), with a line such as "Esta canción ya estaba agregada"

AC8 — Leaving and coming back
Given the owner closes or reloads the page while a song is ingesting or translating
When they come back to that song's progress (by its link) 
Then the current state is shown from the server, not lost
And a song id that does not exist shows "No encontramos esta canción" with a link to add one

AC9 — Secrets and private data stay on the server (negative)
Given any page, request, response, script or log reachable from the browser
Then the API token (`SONGS_API_TOKEN`), the Gemini key and raw provider answers are never present
And lyrics and Spanish lines are never shown, logged or returned by this page's flow before `published`

AC10 — Not usable by anyone else
Given a visitor who is not allowed to use this page (access rule decided at planning)
When they open it or submit the form
Then no song is created, no external request is made, and they see a Spanish "no disponible" message instead of the form

## Out of scope
- Searching LRCLIB by title and artist or showing candidates (S-036); this story takes the LRCLIB id.
- Pasting plain lyrics or tap-to-sync for songs without synced lyrics.
- Editing, deleting or re-translating published songs; reviewing translations (S-016).
- Choosing the translator, model or prompt; changing how Spanish is produced (S-035).
- Mining lyric lines into the deck (S-013); changing the song player or its look.
- Real-time push (websockets); a list of all songs in progress; queues or batches of songs.
- Login, accounts or public sign-up (S-018).

## Open questions
- Security (architect, owner): the API token must never reach the browser. Is the page backed by a Server Action calling the same server service the route handlers use, or does the browser call the route handlers through some server-side step? Either way the contract of the existing endpoints must not change.
- Access (owner, architect): the app is private in v1 with no login (S-018). Who may open this page and trigger ingestion today (local only, a deploy-time switch, a shared secret)? What changes at public release, when anyone triggering ingestion would spend LRCLIB and Gemini quota?
- Order with S-036 (owner): does S-036 (search by title/artist) go first so the form needs no raw LRCLIB id, or do we accept the id/URL (for example pasting an `lrclib.net/api/get/<id>` link) for now and add search later?
- Licensing (licensing-guardian): the page only triggers what the API already does and shows no lyrics before publishing, so no new ruling is expected; confirm if the access answer lets people other than the owner trigger ingestion.
- Where does the page live in navigation (inside Canciones, or a dashboard entry)? Placement only, no behavior impact.

<!-- Sections below are appended by agents during the workflow -->

## Plan
(architect)

## Licensing
(licensing-guardian)

## Test map
| AC | Test | Status |
|----|------|--------|

## Owner decisions (Gate 1, 2026-12-19)
- Approved as drafted. Open questions go to `architect` in /plan-story.

## Handoffs

## Review
(code-reviewer)

## QA
(qa-engineer)
