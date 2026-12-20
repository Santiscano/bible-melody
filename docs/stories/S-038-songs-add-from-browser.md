---
id: S-038
title: "Songs: add a song from the browser and follow it until it is published"
type: feature
status: done
size: M
epic: Songs
depends_on: [S-034, S-035]
adrs: [ADR-0006, ADR-0010, ADR-0011, ADR-0013]
needs: [architect]   # licensing-guardian only if the answer to the access question below changes who may trigger ingestion
created_at: 2026-12-19
closed_at: 2026-12-19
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

(architect, 2026-12-19) Decision record: **ADR-0013 Adding songs from the browser: Server Actions behind a
default-off server flag (Proposed)**. Builds on ADR-0010 and ADR-0011. No code written. Next.js guides read:
`after.md` (usable in Server Functions), `data-security.md` (every Server Action is reachable by direct POST:
check access inside each one), `forms.md`, `connection.md`.

### Decision summary (open questions)

| Question | Decision |
|----------|----------|
| Security | **Server Actions call the same services** the route handlers use (`startIngestion`, `getIngestionStatus`, `requestTranslation`). The token is never read on this path, so it cannot reach the browser. Route handlers and their contracts are **unchanged**. |
| Access (AC10) | **Env flag `SONGS_ADD_FROM_BROWSER`, exactly `yes`, default off** (absent, empty or any other value = off). Read at request time (after `await connection()`) by one gate function used by both pages and every action; actions check it before parsing input. Off: page shows "no disponible" without the form, actions return `{ ok: false, code: "disabled" }`. Valid only while the app runs on `localhost`; S-018 swaps the check for an owner session in the same function. |
| S-036 order | **Accept the LRCLIB id now**: digits, or an `lrclib.net/api/get/<id>` link parsed locally to the id (no fetch). Search stays in S-036. |
| Licensing | **Not needed**: only the owner, on the machine running the app, can trigger ingestion, exactly as with the token today. Same sources, same LRCLIB queue, same Gemini cap and opt-in, nothing shown before `published`. |
| Navigation | Form at **`/songs/new`**, progress at **`/songs/new/[id]`** (the `new` segment wins over `/songs/[id]`; a video id always has 11 characters). Link **"Agregar canción"** at the end of the Canciones section of the sidebar, always visible (the page itself handles the gate). |

### 1. Impacted areas

| Path | Change |
|------|--------|
| `src/server/auth/songs-add-gate.ts` (new) | `server-only`. `isSongsAddEnabled(env = process.env): boolean` → `env.SONGS_ADD_FROM_BROWSER === "yes"`. Never logs values. |
| `src/lib/lrclib.ts` (new) | Pure `parseLrclibId(text: string): number \| null`: trimmed digits (positive integer, ≤ 2^31), or a URL with host `lrclib.net` / `www.lrclib.net`, https, path exactly `/api/get/<digits>`. Anything else → null. No network. |
| `src/schemas/songs.ts` | Export `VideoId`. Add `AddSongForm` (strings from `FormData`, each `.trim().max(500)`; empty optional fields → `undefined`; `offsetMs` digits with optional sign → number) and `toAddSongInput(form)`, which ends in **`AddSongInput.safeParse`** (one source of rules; invalid LRCLIB text maps to field `lrclibId`). Add `SongProgress` view type (below). `AddSongInput` and `SongStatusAnswer` unchanged. |
| `src/server/services/songs/progress.ts` (new) | `server-only`. `getSongProgress(id, now?)`: invalid id or unknown → `{ step: "notFound" }`; else `progressOf(await getIngestionStatus(id), geminiConfig() !== null, now)`. `progressOf` is pure and exported for unit tests. |
| `src/server/services/songs/browser.ts` (new) | `server-only` glue used by the actions: `addSongFromForm(formData, { schedule })`, `retrySong(id, { schedule })`, `retrySongTranslation(id, { schedule })`. Wraps the existing services; logs only `error.name`. |
| `src/server/repositories/song-ingestions.ts` | Add `findRetryRequest(videoId): Promise<SongIngestion["request"] \| null>`, projection `{ request: 1 }`, filter `status: "failed"` (the restart rules stay in `startIngestion`/`restartIngestion`). Nothing else changes. |
| `src/app/songs/new/page.tsx` (new) | Server Component: `await connection()`, gate → `<SongsAddUnavailable/>` or `<AddSongForm action={addSongAction} />`. Reads `?v=<id>` (validated `VideoId`) to prefill the YouTube link after a `lyricsNotFound`. |
| `src/app/songs/new/actions.ts` (new) | `"use server"`, thin: `addSongAction`. |
| `src/app/songs/new/[id]/page.tsx` (new) | `await connection()`, gate, `getSongProgress(id)` → `<SongProgressView progress existing={searchParams.existing === "1"} …actions />`. Shows state only: no title, artist, lyric or Spanish text before `published` (keeps S-034 AC9: seeded pending titles never appear). |
| `src/app/songs/new/[id]/actions.ts` (new) | `"use server"`, thin: `retrySongAction`, `retryTranslationAction`. |
| `src/components/songs/AddSongForm.tsx` (new) | Client. `useActionState(addSongAction)`; fields YouTube link, LRCLIB id or link, title, artist, offset (ms); pending state "Buscando la letra…" (`useFormStatus`); per-field Spanish errors with `aria-invalid` + `aria-describedby`; values kept from the returned state. |
| `src/components/songs/SongProgressView.tsx` (new) | Client. One step at a time; polls with `router.refresh()` every 3 s only while the step is `fetching` or `translating`, stops on any other step, on unmount, and after 10 min (then shows "Actualizar"). Retry buttons call the actions once per click; `retryAfter` disables "Reintentar traducción" until that instant (a timer only re-enables the button, it never calls the action). `aria-live="polite"` on the step line. |
| `src/components/songs/SongsAddUnavailable.tsx` (new) | "No disponible" message, no form. |
| `src/components/nav/Sidebar.tsx` | "Agregar canción" link to `/songs/new` at the end of the Canciones list (also when the list is empty). |
| `src/i18n/es.ts` | New `songsAdd` block (all copy below). |
| `tests/e2e/server.ts`, `tests/e2e/fake-network.mjs` (new) | Env for the e2e server and a preloaded fetch fake (see Test strategy). |
| `docs/architecture.md` | Server Actions list + the browser path, the flag, the new pages. |

Not touched: `src/app/api/songs/**`, `src/server/auth/api-token.ts`, and the S-037 files
(`src/server/services/songs/sources.ts`, `src/server/repositories/rate-limits.ts`, `scripts/content/lib/songs.ts`).

### 2. Document model changes
None. No new collection, field or index. Reads use the existing `_id` lookups (`songs`, `song_ingestions`,
`translator_usage`); the one new read (`findRetryRequest`) is by `_id` with a narrow projection. No backfill.

### 3. Contract changes
Route Handlers: **none**.

New view type (in `src/schemas/songs.ts`, built only on the server):
```ts
SongProgress =
  | { step: "notFound" }
  | { step: "fetching"; songId }                                   // status ingested
  | { step: "translating"; songId }                                // pendingTranslation + translating,
                                                                   //   or translator configured and no reason yet
  | { step: "waiting"; songId; reason?: SongTranslationReason;     // pendingTranslation, nothing running
      translatorConfigured: boolean; retryAfter?: string }         //   (no translator → translatorConfigured false)
  | { step: "failed"; songId; reason: SongFailureReason; canRetry: boolean } // canRetry false for lyricsNotFound
  | { step: "published"; songId; href: `/songs/${songId}` }
```
Codes and ids only: no title, lyric, Spanish line or provider text.

Server Actions (all start with `isSongsAddEnabled()`; all catch and return `serverError`, logging only `error.name`):

| Action | Input | Output |
|--------|-------|--------|
| `addSongAction(prev, formData)` | `FormData`: `youtubeUrl`, `lrclib`, `title?`, `artist?`, `offsetMs?` → `AddSongForm` → `AddSongInput` | Success: `redirect("/songs/new/<id>")`, plus `?existing=1` when `started` is false (AC7). Failure: `{ ok: false, code: "disabled" \| "invalidInput" \| "serverError", fields?: ("youtubeUrl" \| "lrclibId" \| "title" \| "artist" \| "offsetMs")[], values? }` (`values` = the strings the owner typed, to refill the form). Calls `startIngestion(input, { schedule: after })`. |
| `retrySongAction(songId)` | `VideoId` | `{ ok: true, progress }` \| `{ ok: false, code: "disabled" \| "notFound" \| "notAllowed" \| "serverError" }`. Reads `findRetryRequest`, rebuilds `AddSongInput` with `https://www.youtube.com/watch?v=<id>` and calls `startIngestion` (which restarts only `failed` or stale records). |
| `retryTranslationAction(songId)` | `VideoId` | Same result shape. `requestTranslation(id, { schedule: after })`: `notFound` → `notFound`, `notConfigured` → `notAllowed`, `started`/`answer` → `{ ok: true, progress }`. One call per click; never loops. |

Spanish copy (`es.songsAdd`, final wording by `frontend-dev`): title "Agregar canción"; labels "Enlace de YouTube",
"ID de LRCLIB (o enlace lrclib.net/api/get/…)", "Título (opcional)", "Artista (opcional)", "Ajuste de la letra
en milisegundos (opcional, entre -10000 y 10000)"; field errors "Pega un enlace de YouTube válido", "Escribe el
número de LRCLIB (mayor que cero) o su enlace", "Máximo 200 caracteres", "Usa un número entre -10000 y 10000";
steps "Buscando la letra…", "Traduciendo al español…", "Esperando la traducción", "Lista"; "Abrir canción";
"Esta canción ya estaba agregada"; failure reasons: lyricsNotFound "No encontramos la letra con ese ID de LRCLIB",
lyricsUnavailable "LRCLIB está ocupado, intenta más tarde", videoUnavailable "El video no está disponible",
interrupted "La búsqueda se interrumpió", internalError "Algo falló en el servidor"; "Intentar de nuevo";
"Probar con otro ID" (lyricsNotFound → `/songs/new?v=<id>`); translation reasons (one line each) for the five
codes and for "no hay traductor automático configurado; la traducción se hará en una sesión"; "Puedes reintentar
después de las {hora local}"; "Reintentar traducción"; "No encontramos esta canción" + "Agregar una canción";
"Agregar canciones desde el navegador no está disponible en este equipo."; "Actualizar"; "No se pudo
completar. Intenta de nuevo." for `serverError`.

### 4. Storage impact
Zero growth: the page writes exactly what `POST /api/songs` writes today (one `song_ingestions` record per song,
removed fields on publish). No binaries. Ops: one progress refresh every 3 s while a song is in flight reads at most
three documents by `_id` (~1 op/s, bounded to 10 min) — far below the ~100 ops/s free-cluster limit.

### 5. Task list

| # | Agent | Task | Depends | Parallel | Done when |
|---|-------|------|---------|----------|-----------|
| T1 | `qa-engineer` | Write the AC tests first (Test strategy below): unit, integration, component, e2e; add `tests/e2e/fake-network.mjs` and the e2e env in `tests/e2e/server.ts`. First confirm the preload fake is used by `next start` (one throwaway submit with a fixture id); if Next's fetch patching bypasses it, record it in Handoffs and move AC1's happy path to integration only. | — | — | Tests compile and fail for the missing modules/pages only; existing suites still green. |
| T2 | `backend-dev` | Gate, `parseLrclibId`, `AddSongForm`/`toAddSongInput`/`SongProgress` schemas, `progress.ts` (`progressOf` pure), `browser.ts` glue, `findRetryRequest`, the three Server Actions, `docs/architecture.md`. Land the schemas/types first so T3 can start. | T1 | — | Unit + integration tests for AC2, AC4–AC10 green; `pnpm typecheck`/`lint` clean. |
| T3 | `frontend-dev` | Both pages, `AddSongForm`, `SongProgressView`, `SongsAddUnavailable`, sidebar link, `es.songsAdd` copy. Accessible forms (labels, `aria-invalid`, focus on first error), mobile-first, Tailwind only. | T2 schemas/action signatures | with the rest of T2 once the types exist | Component tests and e2e for AC1, AC3–AC8, AC10 green. |
| T4 | `qa-engineer` | Full run: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, `pnpm e2e`; fill `## Test map`; check no network left the e2e server (fake logs zero pass-through to the three hosts). | T2, T3 | — | All green; Test map complete. |
| T5 | Owner | Add `SONGS_ADD_FROM_BROWSER=` (no value) to `.env.example`; set `SONGS_ADD_FROM_BROWSER=yes` in the local `.env.local` to use the page. Accept or reject ADR-0013. | — | any time | Name present; page usable locally. Until then the feature is simply off. |

No `content-engineer`, `alignment-engineer`, `translation-engineer` or `licensing-guardian` task.

### 6. Test strategy
Network: no test reaches YouTube, LRCLIB, Gemini or Atlas. Integration tests use the existing
`mongodb-memory-server`, the `after`/`drain` stand-in and `fakeFetch` from `tests/helpers/songs-api`, and
`vi.stubEnv` for the flag and Gemini variables. The e2e server (`tests/e2e/server.ts`, memory server) sets
`SONGS_ADD_FROM_BROWSER=yes`, `GEMINI_LYRICS_OPT_IN=no`, `GEMINI_API_KEY=""`, and a fixed 40-character
`SONGS_API_TOKEN`, and starts `next start` with `NODE_OPTIONS=--import ./tests/e2e/fake-network.mjs`: the preload
replaces `globalThis.fetch` before Next boots, answers `www.youtube.com/oembed` and `lrclib.net/api/get/<id>`
from fixtures (one fixture id returns 404 for `lyricsNotFound`), throws for `generativelanguage.googleapis.com`,
and passes every other URL through. Seeds already present: published `AAAAAAAAAAA`, pending `CCCCCCCCCCC`,
failed/lyricsNotFound `DDDDDDDDDDD`.

| AC | Level | Location | What it proves |
|----|-------|----------|----------------|
| AC1 | e2e + integration | `tests/e2e/songs-add.spec.ts`, `tests/integration/songs-browser.test.ts` | Submit a fixture video → "Buscando la letra…" without a full reload (same `page` object, no `load` event) → progress page reaches "Esperando la traducción" (no translator in e2e). Integration: `addSongFromForm` creates exactly one record equal to what `POST /api/songs` creates for the same input, ends `pendingTranslation` after `drain()`. |
| AC2 | integration + unit | `tests/integration/songs-browser.test.ts`, `tests/unit/songs-add-form.test.ts` | Title/artist/offset stored in `request`; empty strings are valid and absent; bounds of `AddSongInput` reused. |
| AC3 | unit + component + integration | `tests/unit/song-progress.test.ts`, `tests/component/song-progress.test.tsx` | `progressOf` per status; one step shown at a time; `published` shows "Abrir canción" to `/songs/<id>`; with Gemini fakes, integration goes add → translate → `published`; the rendered DOM contains no fixture lyric or Spanish line before `published`. Polling stops on non-running steps (fake timers). |
| AC4 | unit + integration + e2e | `tests/unit/lrclib-id.test.ts`, `tests/unit/songs-add-form.test.ts`, integration, e2e | Other host / no video id / missing / `0` / `-3` / offset `20000` → field codes; no record written; `fetch` spy never called; e2e shows "Pega un enlace de YouTube válido" next to the field. `lrclib.net/api/get/123` → 123; `evil.com/api/get/123` → null. |
| AC5 | component + integration + e2e | component, integration, e2e (`/songs/new/DDDDDDDDDDD`) | One Spanish line per reason; "Intentar de nuevo" for all but `lyricsNotFound` ("Probar con otro ID"); `retrySongAction` restarts with the stored request; no raw error text in the DOM. |
| AC6 | component + integration + e2e | component, integration, e2e (`/songs/new/CCCCCCCCCCC`) | Five reasons + "no translator"; `retryAfter` disables the button until then; one click → one `requestTranslation`; fake timers prove no automatic call. |
| AC7 | integration + e2e | integration, e2e | Submitting `AAAAAAAAAAA` → "Esta canción ya estaba agregada" + "Abrir canción"; `CCCCCCCCCCC` → its waiting state; record count unchanged. |
| AC8 | e2e | e2e | Reload during progress keeps the server state; `/songs/new/ZZZZZZZZZZZ` and `/songs/new/abc` → "No encontramos esta canción" with link to `/songs/new`. |
| AC9 | e2e + integration | e2e, `tests/unit/repo-hygiene.test.ts` | e2e collects every response body and the page HTML during the flow: never contains the test token, `GEMINI`, the fixture lyric lines or provider text; integration asserts action results contain only codes/ids; logs spy sees only error names. |
| AC10 | unit + integration | `tests/unit/songs-add-gate.test.ts`, integration | Gate true only for exact `yes`; flag off → every action `disabled`, no record, `fetch` never called; page module renders the unavailable component (component test of the page's gate branch). Not covered in e2e: the e2e server runs with the flag on. |

### 7. Risks & mitigations
- **Flag left on in a reachable deploy** → visitors trigger ingestion and spend Gemini quota. Default off, exact
  value, ADR-0013 ties removal to S-018, existing LRCLIB queue and Gemini daily cap bound the damage.
- **Server Actions are public POST endpoints** → gate checked inside each action, before reading input (test AC10).
- **`after()` + `redirect()` in the same action**: `after` is documented for Server Functions; the e2e AC1 run proves
  the work still runs after the redirect. Fallback: return `{ ok: true, songId }` and navigate on the client.
- **Fetch preload vs Next's fetch patching** in `next start` → T1 spike first; fallback in T1.
- **Local `.env.local` leaking into e2e** (real Gemini key) → e2e server sets the Gemini variables explicitly
  (`next start` never overrides variables already in the process).
- **Polling cost / runaway loops** → refresh only while running, 3 s, 10 min cap, never calls a mutating action.
- **Pending titles visible** (S-034 AC9) → progress page shows codes only; existing AC9 e2e stays green.
- **Concurrent S-037** touches `sources.ts` and the LRCLIB backoff only; this story does not edit those files.

### 8. Needs licensing review?
**No.** Who may trigger ingestion does not change (only the owner, on the machine running the app); sources,
LRCLIB queue, Gemini opt-in and cap, and attribution are unchanged; nothing is shown before `published`. Revisit
at S-018 if the gate ever lets someone else in.

### Owner decisions for Gate 2
1. Accept ADR-0013 (flag `SONGS_ADD_FROM_BROWSER=yes`, default off, localhost only until S-018).
2. Add the variable name to `.env.example` and set it in `.env.local` (T5).
3. Placement: "Agregar canción" always visible in the sidebar (alternative: show it only when the flag is on, which
   needs the layout to read the flag at request time; not recommended for v1).

## Licensing
(licensing-guardian)

## Test map
Status (T4, 2026-12-19): PASS = green in the full run; names start with `ACn`.

| AC | Test (file :: name prefix) | Status |
|----|----------------------------|--------|
| AC1 | `tests/integration/songs-browser.test.ts :: S-038 AC1 add a song` (creates once, parity with `POST /api/songs`, action redirect + `after`, no token) | PASS |
| AC1 | `tests/component/add-song-form.test.tsx :: AC1` (labelled fields, "Buscando la letra…" while pending, no reload) ; `tests/component/songs-add-pages.test.tsx :: AC1` | PASS |
| AC1 | `tests/e2e/songs-add.spec.ts :: AC1 AC3 a learner adds a song…` (same document, "Esperando la traducción"); `tests/component/sidebar.test.tsx :: S-038 sidebar link` | PASS |
| AC2 | `tests/unit/songs-add-form.test.ts :: AC2`, `songs-browser.test.ts :: AC2`, `add-song-form.test.tsx :: AC2`, e2e `AC2 the optional title…` | PASS |
| AC3 | `tests/unit/song-progress.test.ts :: AC3`, `tests/component/song-progress.test.tsx :: AC3` (one step, link, polling 3 s, 10 min cap), `songs-browser.test.ts :: AC3` (add → translating → published, codes only) | PASS |
| AC4 | `tests/unit/lrclib-id.test.ts`, `songs-add-form.test.ts :: AC4`, `songs-browser.test.ts :: AC4` (no record, no fetch), `add-song-form.test.tsx :: AC4` (aria, focus, kept values), e2e `AC4 an invalid form…` | PASS |
| AC5 | `song-progress.test.ts :: AC5`, `song-progress.test.tsx :: AC5`, `songs-browser.test.ts :: AC5` (retry restarts with stored request, incl. interrupted), e2e `AC5 …` (x3) | PASS |
| AC6 | `song-progress.test.ts :: AC6`, `song-progress.test.tsx :: AC6` (reasons, retryAfter, one click, no loop), `songs-browser.test.ts :: AC6`, e2e `AC6 a song waiting…` | PASS |
| AC7 | `songs-browser.test.ts :: AC7`, `songs-add-pages.test.tsx :: AC7`, `song-progress.test.tsx :: AC7`, e2e `AC7 …` (x2) | PASS |
| AC8 | `songs-add-pages.test.tsx :: AC8`, e2e `AC8 …` (x2) | PASS |
| AC9 | `songs-browser.test.ts :: AC9` (results and logs), `repo-hygiene.test.ts :: AC9` (client files read no env), e2e `afterEach` (every response body + page HTML) and `AC9 no request left the app…` | PASS |
| AC10 | `tests/unit/songs-add-gate.test.ts`, `songs-browser.test.ts :: AC10` (actions disabled, no record, no fetch), `songs-add-pages.test.tsx :: AC10` (page shows only the message), `repo-hygiene.test.ts :: AC10 .env.example` (red until the owner does T5) | PASS (behavior) ; `.env.example` test FAIL until owner T5 |

## Owner decisions (Gate 1, 2026-12-19)
- Approved as drafted. Open questions go to `architect` in /plan-story.

## Owner decisions (Gate 2, 2026-12-19)
- Gate 2 delegated by the owner: "termina todo hasta la historia 38 y avisame cuando este listo". Plan applied as written; ADR-0013 accepted on that delegation (owner may revert).
- Sidebar link always visible (architect recommendation).
- Owner actions: add `SONGS_ADD_FROM_BROWSER=` to `.env.example`; set it to `yes` in `.env.local` to use the page.

## Handoffs

### qa-engineer (T1) — 2026-12-19
RED: 43 new vitest tests fail (missing modules/pages/exports) and the new e2e tests fail (pages 404); every
existing vitest test (563) and existing e2e spec still passes. Scratch outside the worktree:
`%TEMP%\bible-melody-e2e-network.jsonl` (written by the e2e server, rewritten at each start).

**Fake-network finding.** The preload `tests/e2e/fake-network.mjs` IS used by `next start` (spike with
`POST /api/songs` + `GET`: song reached `pendingTranslation`, log showed fixture answers). So AC1's happy
path stays in e2e. The preload also blocks DNS for youtube.com / lrclib.net / googleapis.com, so even a
bypass cannot leave the machine. **Gotcha:** `next build` type-checks `tests/**` (tsconfig includes it), so
`pnpm build` and `pnpm e2e` fail until T2/T3 land every module the tests import.

**Contract pinned (build to it).**
- `@/server/auth/songs-add-gate`: `isSongsAddEnabled(env = process.env): boolean`, true only for exactly `yes`.
- `@/lib/lrclib`: `parseLrclibId(text): number | null` (digits ≤ 2147483647, or `https://(www.)lrclib.net/api/get/<digits>`, query allowed; else null).
- `@/schemas/songs`: export `VideoId`; `toAddSongInput(raw: Record<string, unknown>): { ok: true; input: AddSongInput } | { ok: false; fields: ("youtubeUrl"|"lrclibId"|"title"|"artist"|"offsetMs")[] }`. `raw` keys: `youtubeUrl`, `lrclib`, `title`, `artist`, `offsetMs`; other keys (e.g. `$ACTION_ID_*`) ignored; blank optional → absent; offset `/^[+-]?\d+$/`; fields deduped, names only. Export types `SongProgress` (Plan §3) and `AddSongFormState = null | { ok: false; code: "disabled"|"invalidInput"|"serverError"; fields?: …; values?: Record<string,string> }`.
- `@/server/services/songs/progress`: `progressOf(answer: SongStatusAnswer, translatorConfigured: boolean, now?: Date): SongProgress`; `getSongProgress(id, now?)` (invalid or unknown id → `{ step: "notFound" }`). `waiting` has `reason?`/`retryAfter?` only when present; `failed.canRetry` false only for `lyricsNotFound`.
- `@/server/services/songs/browser` (checks the gate FIRST, before parsing): `addSongFromForm(formData, { schedule }) → { ok: true; songId; started } | { ok: false; code; fields?; values? }` (`values` = all five typed strings, only on `invalidInput`); `retrySong(id, { schedule })`, `retrySongTranslation(id, { schedule })` → `{ ok: true; progress } | { ok: false; code: "disabled"|"notFound"|"notAllowed"|"serverError" }`. `retrySong`: unknown/invalid id → `notFound`; exists but not failed/interrupted (pending, published) → `notAllowed`. `retrySongTranslation`: no translator → `notAllowed`; too early → `{ ok: true, progress: waiting+retryAfter }` with no Gemini call; second call while running → same `translating`, one job only.
- **Plan gap to fix in T2:** `findRetryRequest` filters `status: "failed"`, but an interrupted song is a stale `ingested` record (`answerOf` shows failed/interrupted, `canRetry: true`). The test `AC5 retrySong also restarts an interrupted song` requires retry to work for it too.
- `@/app/songs/new/actions`: `addSongAction(prev, formData)`: gate first; success → `redirect("/songs/new/<id>")`, `?existing=1` when `started` is false; failure → returns the state above (no redirect). `@/app/songs/new/[id]/actions`: `retrySongAction(songId)`, `retryTranslationAction(songId)` (same result shape as `browser.ts`).
- Pages: default exports `@/app/songs/new/page` (`{ searchParams: Promise<{ v?: string }> }`) and `@/app/songs/new/[id]/page` (`{ params: Promise<{ id }>, searchParams: Promise<{ existing?: string }> }`); both `await connection()` and gate; flag off → only `SongsAddUnavailable` (no form; progress page never calls `getSongProgress`). `?v=` prefills `https://www.youtube.com/watch?v=<id>` only if it is a valid `VideoId`.
- Components: `AddSongForm({ action })` (named export; `useActionState`, initial `null`), `SongProgressView({ progress, existing?, retryAction, retryTranslationAction })`, `SongsAddUnavailable()`.

**UI hooks pinned.** Inputs named `youtubeUrl`, `lrclib`, `title`, `artist`, `offsetMs`, labelled by regex `/Enlace de YouTube/`, `/ID de LRCLIB/`, `/Título \(opcional\)/`, `/Artista \(opcional\)/`, `/Ajuste de la letra en milisegundos/`. Submit button name exactly **"Agregar canción"** (also the h1 and sidebar link text). Form `noValidate`, no `type=url`, no `required` (server messages must show). Errors: `aria-invalid="true"` + `aria-describedby` to the Spanish message; focus the first invalid field; keep typed values via `defaultValue` from `state.values` (React resets uncontrolled forms). Pending: text "Buscando la letra…" and all buttons disabled. Server error: `role="alert"` "No se pudo completar. Intenta de nuevo."; `disabled` code shows the unavailable text. Progress view: `role="status"` + `aria-live="polite"` holds the one step line; `data-testid="waiting-reason"` holds the one-line reason (distinct text per each of the 5 reasons and for "no translator", containing "traductor automático" in the no-translator case; no raw codes anywhere); "Reintentar traducción" only when `translatorConfigured`, disabled until `retryAfter` (timer only re-enables) with a "Puedes reintentar después de las …" line; retry buttons ignore a second click while running; `failed` + `lyricsNotFound` → link "Probar con otro ID" to `/songs/new?v=<id>` and no retry button; polling `router.refresh()` every 3 s only for `fetching`/`translating`, stop after 10 min and show an "Actualizar" button. Not-found view: "No encontramos esta canción" + link "Agregar una canción" to `/songs/new`. Sidebar: link "Agregar canción" to `/songs/new` at the end of Canciones, also with no or failed song list; `aria-current="page"` on `/songs/new`.

**e2e fixtures.** Fake answers: any video gets the fixture oEmbed except `NNNNNNNNNNN` (404 → `videoUnavailable`); LRCLIB id `404` → 404 (`lyricsNotFound`), any other id → the 10-line fixture. Never use LRCLIB 503/429 in e2e (60 s shared backoff).

**Owner (T5):** `repo-hygiene.test.ts :: AC10 .env.example names SONGS_ADD_FROM_BROWSER` stays red until `SONGS_ADD_FROM_BROWSER=` is added to `.env.example` (agents may not edit `.env*`).

### frontend-dev (T3) — 2026-12-19
Built to the T1 contract: `src/app/songs/new/page.tsx`, `src/app/songs/new/[id]/page.tsx`, `AddSongForm`, `SongProgressView`, `SongsAddUnavailable`, sidebar link (end of Canciones), `es.songsAdd` + `es.nav.addSong`. `tests/component`: 146 pass; `tsc --noEmit` and eslint clean. e2e not run (orchestrator). Notes: `AddSongForm` has one extra optional prop `initialYoutubeUrl` (the page passes it from `?v=`, form keyed by it). `SongProgressView` takes `refresh` out of `useRouter()` so polling is not restarted by a new router object; a retry answer shows until the server sends a new `progress` prop. Retry time uses `toLocaleTimeString("es")` with `suppressHydrationWarning`.

### backend-dev (T2) — 2026-12-19
Done: gate `isSongsAddEnabled`, `parseLrclibId`, `VideoId`/`AddSongForm`/`toAddSongInput`/`SongProgress`/`AddSongFormState`/`SongRetryResult` (`src/schemas/songs.ts`), `progress.ts`, `browser.ts`, `findRetryRequest`, the three Server Actions, `docs/architecture.md`. Route handlers untouched; no new collection or index; token never read.
**Plan deviation:** `findRetryRequest(videoId, staleBefore)` matches `failed` OR `ingested` not touched since `staleBefore` (same rule as `restartIngestion`/`STALE_AFTER_MS`), so retry works for interrupted songs.
**T1 test defects (tests not edited):** (1) `songs-add-form.test.ts :: AC4 a title or artist over 200 characters`: its last line expects `fieldsOf(valid 200/200)` to equal `[]`, but `fieldsOf` asserts `ok === false` first, so a valid input can never pass. (2) `songs-browser.test.ts :: AC6 one retry click…` and `AC6 the Server Action retryTranslationAction…`: the first Gemini call is a 503, which (S-035, unchanged) sets the global not-before to now+60 s, so an immediate retry at the same fake instant correctly answers `waiting / translatorQuotaExceeded + retryAfter` and starts nothing. The tests need `vi.setSystemTime(NOW + 61 s)` before the retry. (3) `repo-hygiene AC10 .env.example` stays red until T5 (owner).

### orchestrator — 2026-12-19 (implementation checks)
- Test fixes (no assertion weakened): `tests/unit/songs-add-form.test.ts` AC4 valid 200/200 case now checks `toAddSongInput(...).ok` (the `fieldsOf` helper asserts a failure first); `tests/integration/songs-browser.test.ts` AC6 retry tests move the clock 61 s past the 60 s wait a Google 503 sets (S-035), as the preceding test already proves; `tests/e2e/songs-add.spec.ts` network helpers ignore loopback entries (Next's own RSC fetch to the e2e server after a redirect), external hosts still counted.
- Checks (Node 24): vitest 791/792 (only `AC10 .env.example names SONGS_ADD_FROM_BROWSER`, owner task T5); tsc clean; eslint 0 errors (2 pre-existing warnings); `next build` ok; Playwright 29 passed, 1 skipped (`@live`); network log: 0 external pass-through.

### frontend-dev (review loop 1) — 2026-12-19
Finding 2 confirmed (RED test: new past `retryAfter` after mount left "Reintentar traducción" disabled). Fix in `SongProgressView`: the effect always schedules `setNow` after `max(0, retryAfter - now)`, so the enabled state follows the current time for every `retryAfter` (past, or future that elapses while mounted); no polling, never starts an attempt. A past value enables on the next tick (0 ms timer; also keeps the lint rule against setState in effects). Waiting without attempt (`reason` absent, translator configured) already renders `waitingReasons.generic` with the button enabled; no copy added.

## Review
(code-reviewer, 2026-12-19) Diff `main...HEAD` (5 commits). Checks run (Node 24): S-038 vitest files 247/248
(only `repo-hygiene AC10 .env.example`, owner task T5); `tsc --noEmit` clean; eslint on `src tests` clean.
`next build`/e2e not run (qa-engineer runs them).

**Verdict: CHANGES_REQUESTED** (one major finding).

1. **major** — `src/server/services/songs/progress.ts:37` (`if (translatorConfigured && !reason) return { step: "translating" }`).
   A `pendingTranslation` song with a translator configured, no `translation` sub-document and nothing running
   (ingested before Gemini was configured, or `runAutoTranslation` threw before `claimTranslation`,
   `auto-translation.ts:120`) shows "Traduciendo al español…" indefinitely: it polls 10 min, then only offers
   "Actualizar", and never offers "Reintentar traducción". This breaks AC6 ("otherwise it offers Reintentar
   traducción") and AC3 (the step shown must be true), and it is reachable through AC7 (re-sending such a video).
   `answer.translating` already marks running work. Fix: return `{ step: "waiting", songId, translatorConfigured: true }`
   here (the unused `es.songsAdd.waitingReasons.generic` copy then fits); a click is safe because `claimTranslation`
   is atomic. Update `tests/unit/song-progress.test.ts:23` and add a component or integration case (pending, no
   translation, translator on → button enabled). Plan §3 allowed the old mapping, so record the deviation.
2. **minor** — `src/components/songs/SongProgressView.tsx:60,98`. If a `retryAfter` comes in that is already past
   but later than the `now` captured at mount, `wait <= 0` returns without updating `now`, so `retryBlocked` stays
   true until remount. Fix: call `setNow(Date.now())` in that branch, or compare against `Date.now()` at render.
3. **minor** — `src/server/services/songs/browser.ts:76`. `retrySong` restarts `failed/lyricsNotFound` although
   `canRetry` is false for it; a direct POST spends one LRCLIB call to get the same answer (`POST /api/songs` does
   the same today, so it is not a security hole). Return `notAllowed` for `lyricsNotFound` to match the UI rule.
4. **nit** — `src/server/services/songs/progress.ts:13,15`: the `now` parameter is unused (`void now`). Drop it or use it.
5. **nit** — `src/server/services/songs/browser.ts:49`: `values` sends back raw, untrimmed strings of any length.
   Cap them at the 500-character form limit.

Orchestrator test fixes checked: none weakens an assertion. The 200/200 case now asserts success directly; AC6
moves the clock past the S-035 503 wait, and the preceding test still covers the "too early" path; the e2e filter
drops only `127.0.0.1` and `localhost`, so external hosts are still counted.

### Security
- Gate: `isSongsAddEnabled()` runs first in `addSongFromForm`, `retrySong` and `retrySongTranslation` (all three
  actions go through them). It checks exactly `=== "yes"` and reads the value on every call. Both pages skip the form
  and `getSongProgress` when the flag is off. The gate fails closed.
- No secret on this path: the token is never read, logs carry `error.name` only, and results and props hold codes
  and ids only. Client files read no env (hygiene test). No lyric or Spanish text appears before `published`.
- Input: YouTube links are checked by `AddSongInput`/`parseYouTubeId`. An LRCLIB link is parsed locally (https,
  host allow-list, no userinfo or port, exact path, 1..2^31-1) and never fetched. The 500/200-character limits and
  the ±10000 offset apply. Action ids are coerced with `String()` and checked by `VideoId` before any DB use (no
  operator injection).
- Route handlers are unchanged. Retries: `startIngestion`/`restartIngestion` and `claimTranslation` are atomic, the
  UI ignores double clicks, and the translator gate (S-035 waits) is checked before claiming. There is no automatic
  retry loop.

### Loop-1 re-review — 2026-12-19
(code-reviewer, commit 91ecc99; only findings 1-5 rechecked. Ran S-038 unit, component and integration progress/browser
files on Node 24: 109/109 pass.)

1. **Resolved.** `progress.ts` drops the `translatorConfigured && !reason` line; a pending song with nothing running
   maps to `waiting` with `translatorConfigured`, so "Reintentar traducción" shows. The unit test was updated, and an
   integration case shows the retry starts one attempt and publishes. The Plan §3 deviation is recorded in the handoff.
2. **Resolved.** `SongProgressView.tsx` now always schedules `setNow` after `max(0, retryAfter - now)`. The new
   component test (a past `retryAfter` that arrives after mount leaves the button enabled, with no automatic attempt) passes.
3. **Resolved.** `retrySong` returns `notAllowed` for `failed` with a non-retryable reason. It uses `retryableReason`,
   the same rule the page uses. The integration test checks that no LRCLIB call is made and no job is queued.
4. **Resolved.** The unused `now` parameter was removed from `progressOf`.
5. **Resolved.** `echoFormText` trims the echoed values and cuts them at 500 characters; an integration test covers it.

The fixes add no blocker or major issue.

**Verdict: APPROVE**

## QA
(qa-engineer, T4, 2026-12-19, HEAD 319daf6, Node 24)

- `vitest run`: 791 passed, 1 failed (792, 44 files). The one failure is `repo-hygiene.test.ts` "AC10 .env.example names SONGS_ADD_FROM_BROWSER" (owner task T5, expected).
- `next typegen` + `tsc --noEmit`: clean.
- `eslint .`: 0 errors, 2 warnings (pre-existing, `scripts/content/cli.ts`).
- `next build`: OK (`/songs/new` and `/songs/new/[id]` listed).
- Playwright: 29 passed, 1 skipped (`@live`).
- Network log (`%TEMP%\bible-melody-e2e-network.jsonl`, 17 entries): 10 fixture answers (youtube oembed, lrclib), 7 loopback `127.0.0.1` pass-through (Next's own RSC fetches); 0 pass-through to youtube.com, lrclib.net, googleapis.com.
- Test fixes in 16284bc reviewed: the 200/200 case still asserts the input is valid (`.ok` true); the 61 s clock move matches the S-035 60 s 503 wait and the retry assertions are unchanged (published assertion now uses the same instant); the e2e network helper only drops loopback, external hosts are still counted and asserted empty. No assertion weakened.
- AC coverage: AC1-AC9 proven at the levels the Plan states. AC10 behavior (gate, actions disabled, page shows only the message) is proven; its `.env.example` part is red until T5. AC10 is not covered in e2e (server runs with flag on), as the Plan states.

**Verdict: PASS**, with one open owner item: add `SONGS_ADD_FROM_BROWSER=` to `.env.example` (T5) to turn the last test green. Not a code defect.

### qa-engineer (T4) — 2026-12-19
Full run done on HEAD 319daf6; verdict PASS (see `## QA`). Test map statuses filled. Only red test: `.env.example` name check, owner T5. No scratch left in the worktree; outside it only `%TEMP%\bible-melody-e2e-network.jsonl`.

### backend-dev (review loop 1) — 2026-12-19
Findings 1, 3, 4, 5 confirmed RED first, then fixed (finding 2 is frontend).
- 1: `progressOf` maps `pendingTranslation` + nothing running to `waiting` (with `translatorConfigured`), so "Reintentar traducción" shows; the old "translating when configured and no reason" line is gone (deviation from Plan §3, as the reviewer noted). Frontend copy `es.songsAdd.waitingReasons.generic` already exists. Test: unit case updated; integration case proves `retrySongTranslation` starts one attempt and publishes.
- 3: `retrySong` returns `notAllowed` for `failed/lyricsNotFound` with no LRCLIB call; the rule is `retryableReason` in `progress.ts`, shared with the progress mapping.
- 4: the unused `now` param of `progressOf` was removed (`getSongProgress` keeps its own for the status read); test call sites updated.
- 5: `echoFormText` (schemas) trims and caps echoed values at 500 characters.
Checks: vitest 795/796 (only the owner T5 `.env.example` test red), tsc and eslint clean. Risk: none.
