---
id: S-024
title: "Chapter audio plays without local files (remote fallback)"
type: feature
status: done
size: S
epic: Scale & polish
depends_on: [S-003, S-005]
adrs: [ADR-0009]
needs: [licensing-guardian]
created_at: 2026-12-17
closed_at: 2026-12-28
---

# S-024 — Chapter audio plays without local files (remote fallback)

## User story
As a learner, I want every chapter to play with its audio even when the app runs on a server that has no downloaded files, so that I can listen and read John from the deployed app exactly as I do locally.

## Context
- The database now lives in MongoDB Atlas. Chapter documents store `audio.url = "/api/audio/<file>.mp3"` (the schema requires the `/api/audio/` prefix). Those documents must not change.
- Today `/api/audio/[file]` serves only from `AUDIO_DIR` or `.data/audio` (163 MB, gitignored) and returns 404 if the file is missing. A deployed server will not have those files.
- The files were downloaded from `https://openbible.com/audio/david/<file>` (BSB, public domain, supports byte ranges: 206, `Accept-Ranges: bytes`, `audio/mpeg`). It is the same recording the verse timings were aligned to, so sync keeps working.
- ADR-0009 (Proposed) chose local disk for v1 and left the deploy decision to S-018. This story prepares S-018 and updates ADR-0009.
- Does not touch cards, reviews or scheduling, so no `learning-designer` is needed. `licensing-guardian` is listed only to confirm redirecting to the provider is fine (public domain recording).

## Acceptance criteria
AC1 — Local file still wins
Given the file `BSB_43_Jhn_003_D.mp3` exists in the local audio folder
When the browser requests `/api/audio/BSB_43_Jhn_003_D.mp3` (with or without a `Range` header)
Then the response is served from disk exactly as today (200, or 206 with the requested bytes), with no redirect.

AC2 — Missing local file redirects to the original recording
Given a valid file name whose mp3 is not in the local audio folder
When the browser requests `/api/audio/<file>.mp3`
Then the response is a redirect whose `Location` is `https://openbible.com/audio/david/<file>.mp3`.

AC3 — Playback and seeking work through the redirect
Given the deployed app has no local audio and John 3 is open in the Reader
When the learner presses play, seeks, and repeats a verse
Then audio plays and seeks without errors, and the highlighted verse matches what is heard (the browser follows the redirect and gets 206 from the provider).

AC4 — No open redirect
Given a request whose name does not match the valid pattern (e.g. `../x.mp3`, `a.mp3.evil`, `%2f`, `http://evil.com/x.mp3`, a non-mp3 name)
When it reaches `/api/audio/[file]`
Then the response is 404 and there is no redirect.
And for every valid name the redirect target host and path prefix are always the declared openbible base URL, never taken from the request.

AC5 — Unknown chapter file (edge)
Given a valid-looking name that does not exist locally and does not exist at the provider
When the browser requests it
Then the redirect is issued and the provider's 404 reaches the browser; the Reader shows its existing "audio not available" state and the rest of the page keeps working.

AC6 — No data or repo changes
Given the 21 John chapters already in MongoDB Atlas
When this story is complete
Then no chapter document is modified, no audio file is added to git or to MongoDB, and `.data/audio` stays gitignored.

AC7 — Docs
Given ADR-0009
When this story is complete
Then it records the remote fallback (local first, then redirect to the provider), its trade-offs (dependency on openbible availability, no bandwidth cost for us) and what S-018 still decides.

## Out of scope
- Copying audio into object storage or a CDN, or proxying/streaming bytes through our server.
- Changing chapter documents or the `/api/audio/` URL contract.
- Adding other audio providers or versions.
- Re-aligning timings.
- Hosting choice, auth and deploy itself (S-018).
- Offline mode or caching audio in the browser (service worker).

## Open questions
- Redirect status: 302/307 (temporary, safe if the base changes, preserves method and Range semantics) or 308/301 (cacheable, but hard to undo)? Suggested: 307/302.
- Should the remote base stay hard-coded in the catalog (`BSB.audioBaseUrl`) or also be overridable by an env var? Suggested: reuse the catalog value, no new variable, to keep the redirect target non-configurable by request.
- Cache headers on the redirect (e.g. short `Cache-Control: public, max-age=...`) to avoid one extra hop per seek; and should local-served responses keep their current headers? Suggested: short public cache on the redirect only.
- Should the route do a HEAD check at the provider before redirecting? Suggested: no, to keep it cheap; AC5 covers failure.
- Does a Range request to the provider across origins need CORS? The Reader uses a plain audio element, so it should not; to be confirmed in the plan.

Gate 1 (2026-12-17): the owner approved the story as presented, which said the suggested answers apply unless changed. So the defaults are: a temporary redirect (307/302), the base comes from the catalog with no new env var, a short public cache on the redirect only, and no HEAD check. CORS is still for the architect to confirm.

## Plan
(architect, 2026-12-17)

**Goal:** `/api/audio/[file]` serves the local file when there is one. Otherwise it redirects to the same BSB recording at openbible.com, so a deploy without `.data/audio` plays and seeks every chapter.

**Architecture:** The existing Route Handler stays thin. `audioResponse` in `src/server/services/audio.ts` gets one new branch: a valid name with no non-empty local file gets a `307` response. The redirect target is built only from a constant base URL. That constant moves from `scripts/content/catalog.ts` into `src/` so the server never imports `scripts/`. No schema, document, index or UI change.

**ADR:** amendment proposal in `docs/adr/0009-audio-hosting-v1.md` ("Amendment 1 — remote fallback"). The status line is unchanged.

### Global constraints
- Chapter documents and the `/api/audio/` URL contract do not change (AC6, out of scope).
- The redirect target is always `https://openbible.com/audio/david/<file>`. It is never derived from the request, and there is no new env var (Gate 1 default).
- Temporary redirect only, with a short public cache on the redirect only. Local responses keep `Cache-Control: private, max-age=3600` (Gate 1 default).
- No HEAD check to the provider (Gate 1 default).
- No live network in CI (`testing-conventions`). Route handlers must not export `runtime` (Cache Components).
- Before touching the route, `backend-dev` reads the Route Handler guide in `node_modules/next/dist/docs/` (AGENTS.md).

### 1. Impacted areas
| Path | Change |
|------|--------|
| `src/server/domain/audio-source.ts` (new) | `BSB_AUDIO_BASE_URL` constant + `remoteAudioUrl(file)`. Pure, no I/O, no `server-only`, because the content scripts import it too. |
| `src/server/services/audio.ts` | Missing, empty or unreadable local file + valid name → 307. Everything else unchanged. |
| `src/app/api/audio/[file]/route.ts` | Unchanged (still thin). |
| `scripts/content/catalog.ts` | `audioBaseUrl: BSB_AUDIO_BASE_URL` (imported from `src/`). One source of truth. |
| `tests/integration/audio.test.ts`, `tests/unit/audio-source.test.ts`, `tests/unit/repo-hygiene.test.ts`, `tests/component/reader.test.tsx`, `tests/e2e/audio.spec.ts`, `tests/e2e/audio-remote.live.spec.ts`, `tests/e2e/server.ts` | Tests (see the test strategy). |
| `docs/architecture.md`, `docs/adr/0009-audio-hosting-v1.md` | Docs (AC7). |

**Where the base URL lives.** `src/` must not import `scripts/`. Today nothing in `src/` does: the dependency runs only `scripts → src` (`cli.ts` imports `src/schemas`, `src/server/...`). Importing `scripts/content/catalog.ts` from the server would put pipeline code into the Next build graph. Duplicating the string risks the two copies drifting apart. So the constant moves to `src/server/domain/audio-source.ts` and the catalog imports it. Stored `audio.provenance.url` (set in `cli.ts` `ingestAudio`/`build`) already holds the full source URL. Reading it would cost one MongoDB read per audio request, and every seek is a new request: that wastes the ~100 ops/s budget, and it makes the target come from data instead of code. Rejected.

### 2. Document model changes
None. No collection, field, Zod schema, index or backfill change. `Chapter.audio.url` keeps `startsWith("/api/audio/")`.

### 3. Contract changes: `GET /api/audio/[file]`
Input: path param `file`, optional `Range` header. Validation stays `SAFE_NAME = /^[A-Za-z0-9_-]+\.mp3$/`. That is an allow-list, so a Zod schema adds nothing here.

| Condition | Response |
|-----------|----------|
| `file` fails `SAFE_NAME` | `404`, empty body, **no `Location`**. The filesystem is not touched. |
| Local file exists, is a regular file, size > 0 | Exactly as today: `200` full or `206` range (`Accept-Ranges`, `Content-Type: audio/mpeg`, `Cache-Control: private, max-age=3600`), `416` for an unsatisfiable range |
| Valid name; local file missing, empty, a directory, or `stat` fails for any reason | `307`, empty body, `Location: https://openbible.com/audio/david/<file>`, `Cache-Control: public, max-age=3600`. Same with or without `Range`. |

Implementation notes (decisions, not code):
- Build the response with `new Response(null, { status: 307, headers: { Location, "Cache-Control": ... } })`. **Do not use `Response.redirect()`**: it returns immutable headers, so `Cache-Control` cannot be added.
- **307, not 302.** For a GET, browsers follow both the same way, and they re-send `Range` on the followed request (the Fetch spec strips only `Authorization` on cross-origin redirects). 307 also forbids changing the method. That is irrelevant for GET, but it states the intent, and it is what Next's own `redirect()` uses in Route Handlers. 301/308 are rejected: browsers may cache them indefinitely, so moving to object storage (S-018) could not be undone for existing users.
- **Cache.** Without `Cache-Control`, browsers do not cache 307s, so every seek (a new range request) would pay an extra round trip to our server. `public, max-age=3600` lets the browser reuse the redirect and go straight to the provider. One hour matches the local response and limits staleness if a local file appears later. `public` is safe: the response is identical for every user and carries no data.
- **No open redirect.** The target is `remoteAudioUrl(file)` = `BSB_AUDIO_BASE_URL + file`. It is only called after `SAFE_NAME` passes, and that pattern contains no `/`, `\`, `%`, `:`, `?`, `#`, `@` or `.` other than the extension. Defense in depth: `remoteAudioUrl` throws if the resulting URL does not have origin `https://openbible.com` and a pathname starting with `/audio/david/`. Nothing from the request other than the validated name is used: no `Host` header, no query string, no env var.
- **CORS: not needed.** The Reader (and `ReviewSession`) use a plain `<audio src>` with no `crossOrigin` attribute. Media fetches then run in `no-cors` mode. Following a same-origin to cross-origin redirect is allowed, and the browser can play and seek an opaque response, with range requests answered `206` by the provider. Nothing in `src/` uses `crossOrigin`, `AudioContext`/`createMediaElementSource`, canvas, or `fetch()` of the audio (checked with grep, 2026-12-17). openbible.com sends **no** `Access-Control-Allow-Origin` (checked with curl, 2026-12-17). So any future change that adds `crossOrigin="anonymous"`, Web Audio, or a `fetch` of the file **would break** playback in a deploy. A future CSP must include `media-src https://openbible.com`, and `Cross-Origin-Embedder-Policy: require-corp` must not be enabled. The ADR amendment records this. The provider URL is HTTPS, so there is no mixed content. Browsers refuse to mix origins inside one media resource. Here every request for a given file goes to the same final origin, so that rule is not triggered.
- `HEAD` stays whatever Next does for a GET-only handler. No new export.

### 4. Storage impact
None. MongoDB size unchanged. No binaries in MongoDB or git. `.data/` stays gitignored. Audio bytes never pass through our server in the fallback path.

### 5. Task list
All tasks are sequential except where marked. Small story: one PR.

**Task 1: AC tests first (red)** (`qa-engineer`, depends on: none)
- Files: `tests/integration/audio.test.ts` (modify), `tests/unit/audio-source.test.ts` (new), `tests/unit/repo-hygiene.test.ts` (new), `tests/component/reader.test.tsx` (modify), `tests/e2e/audio.spec.ts` (new), `tests/e2e/audio-remote.live.spec.ts` (new), `tests/e2e/server.ts` (modify for the live spec only).
- Interfaces it expects from Task 2: `import { BSB_AUDIO_BASE_URL, remoteAudioUrl } from "@/server/domain/audio-source"`, `BSB_AUDIO_BASE_URL: "https://openbible.com/audio/david/"`, `remoteAudioUrl(file: string): string`.
- Steps: write the tests in the test strategy (§6), run `pnpm test`, confirm the new S-024 tests fail for the right reason (404 instead of 307, module not found).
- Existing test change: in the `S-003 AC4` table, `missing.mp3` and `empty.mp3` move from "404" to the S-024 redirect tests, because the story changes that behavior (AC2). `secret.txt`, `../a.mp3`, `..\\a.mp3`, `%2e%2e/a.mp3` stay 404. Record this in the Handoff.
- Done when: every S-024 test exists, is named `AC<n> …`, fails red, and the Test map in this story is filled.

**Task 2: Remote fallback** (`backend-dev`, depends on: Task 1)
- Create `src/server/domain/audio-source.ts`: `export const BSB_AUDIO_BASE_URL = "https://openbible.com/audio/david/"` and `export function remoteAudioUrl(file: string): string` (with the origin and path-prefix assertion from §3).
- Modify `src/server/services/audio.ts`: after the `SAFE_NAME` guard, a falsy `size` (missing, error, 0 bytes, not a file) returns the 307 from §3 instead of 404. Update the doc comment to cite ADR-0009 amendment 1.
- Modify `scripts/content/catalog.ts`: `audioBaseUrl: BSB_AUDIO_BASE_URL` via relative import `../../src/server/domain/audio-source`. `pnpm content` still type-checks and runs (no `server-only` in that module).
- Done when: `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm e2e` pass (the live spec is skipped), and no file under `src/` imports `scripts/`.

**Task 3: Docs (AC7)** (`backend-dev`, depends on: Task 2; **can run in parallel with Task 4**)
- `docs/architecture.md`: replace the `GET /api/audio/[file]` line with "local recordings with byte ranges; missing files redirect (307) to the openbible.com recording (ADR-0009 amendment 1)". Update the open question on object storage: S-018 now decides whether to mirror, not whether audio works at all.
- ADR-0009: the amendment is already proposed by the architect. `backend-dev` only fixes it if the implementation diverged. Status line untouched.
- Done when: the docs match the behavior, and the code-reviewer confirms AC7.

**Task 4: Live and manual verification of AC3/AC5** (`qa-engineer`, depends on: Task 2; **can run in parallel with Task 3**)
- Run `E2E_LIVE=1 pnpm e2e --grep @live`. Then run the app (`run` skill) with `AUDIO_DIR` pointing to an empty folder against the real data, open John 3, and play, seek and repeat a verse. Confirm by ear that the highlight matches what is heard, and that DevTools shows `307` then `206` from openbible.com.
- Done when: results are recorded in `## QA` with date and browser.

**Licensing** (`licensing-guardian`, in parallel with Tasks 1–2): verdict in `## Licensing` on redirecting learners' browsers to openbible.com for the public-domain BSB "david" recording, and on keeping the existing attribution.

### 6. Test strategy
| AC | Level | Location | What it proves |
|----|-------|----------|----------------|
| AC1 | integration | `tests/integration/audio.test.ts`, `describe("S-024 remote fallback")` | With `AUDIO_DIR` = temp dir holding `BSB_43_Jhn_003_D.mp3` (bytes `0123456789`): no Range → `200`, body intact, `location` null; `bytes=2-4` → `206`, `content-range: bytes 2-4/10`, `location` null; `cache-control` still `private, max-age=3600`. |
| AC2 | integration | same file | `BSB_43_Jhn_004_D.mp3` absent → `307`, `location === "https://openbible.com/audio/david/BSB_43_Jhn_004_D.mp3"`, `cache-control === "public, max-age=3600"`, empty body. Same with `Range: bytes=100-` (307, not 206/416). `empty.mp3` (0 bytes) → 307. A directory named `dir.mp3` in `AUDIO_DIR` → 307. |
| AC2 | e2e (CI, no network) | `tests/e2e/audio.spec.ts` | Through real Next routing: `request.get("/api/audio/BSB_43_Jhn_004_D.mp3", { maxRedirects: 0 })` → 307 + exact `location`. `maxRedirects: 0` means no call to the provider. |
| AC3 | e2e **live, opt-in** | `tests/e2e/audio-remote.live.spec.ts`, tagged `@live`, `test.skip(!process.env.E2E_LIVE)` | When `E2E_LIVE=1`, `tests/e2e/server.ts` also publishes a fixture chapter whose `audio.url` is `/api/audio/BSB_43_Jhn_003_D.mp3` (not in `AUDIO_DIR`), with fixture timings shorter than the real recording. The test: play → `currentTime` advances, no `role="alert"`; click verse N → `currentTime ≈ startMs/1000` and playback continues; repeat verse loops; the active verse follows `currentTime`. |
| AC3 | manual | `## QA` | Real John 3, empty `AUDIO_DIR`, ear check of sync, DevTools 307 → 206. |
| AC4 | integration | `tests/integration/audio.test.ts` | Table, each → `404` and `location` null: `../x.mp3`, `a.mp3.evil`, `%2f`, `%2fx.mp3`, `http://evil.com/x.mp3`, `//evil.com/x.mp3`, `x.wav`, `secret.txt`, `a.MP3`, `.mp3`, `a b.mp3`, `""`. |
| AC4 | unit | `tests/unit/audio-source.test.ts` | For a table of valid names, `new URL(remoteAudioUrl(n))` has `origin === "https://openbible.com"` and pathname `"/audio/david/" + n`. `remoteAudioUrl("../x.mp3")` and `remoteAudioUrl("//evil.com/x.mp3")` throw. `BSB.audioBaseUrl === BSB_AUDIO_BASE_URL` (single source). |
| AC4 | e2e (CI) | `tests/e2e/audio.spec.ts` | `request.get("/api/audio/..%2fx.mp3", { maxRedirects: 0 })` and `"/api/audio/x.wav"` → 404, no `location`. Proves the decoded param still fails the pattern. |
| AC5 | integration | `tests/integration/audio.test.ts` | `BSB_43_Jhn_999_D.mp3` (not local) → 307 to the provider. No HEAD/fetch: `vi.spyOn(globalThis, "fetch")` not called. |
| AC5 | component | `tests/component/reader.test.tsx` | Dispatching `error` on the `<audio>` element shows "No se pudo cargar el audio…". Verses stay rendered, and mining a verse still works (the existing test covers only the `NotSupportedError` path on `play()`). |
| AC6 | unit | `tests/unit/repo-hygiene.test.ts` | `.gitignore` contains `/.data/`. `git ls-files "*.mp3"` (via `execFileSync`) is empty. The `Chapter` schema still requires the `/api/audio/` prefix (existing). Code review confirms no repository/publish change. |
| AC7 | review | code-reviewer | ADR-0009 amendment + `docs/architecture.md` describe local-first, redirect, trade-offs, S-018 leftovers. |

### Review focus (inputs the ACs imply but do not name)
1. Zero-byte or partially downloaded local file: must redirect, not serve 0 bytes. Pinned in AC2 integration (`empty.mp3`).
2. `stat` errors other than "not found" (a directory, no permission): must redirect, not 500. Pinned (`dir.mp3`).
3. `Range` header on a missing file: must be 307, not 206/416. Pinned in AC2.
4. Uppercase extension or other near-miss names (`a.MP3`): 404, never redirected. Pinned in AC4.
5. A cached redirect after a local file appears: the browser keeps going to the provider for up to 1 h. Accepted and documented in the ADR. No test.

### 7. Risks & mitigations
| Risk | Mitigation |
|------|------------|
| openbible.com down, slow, or URL layout changes → no audio in the deploy | The Reader already shows "audio not available" (AC5). The base URL is one constant. Temporary redirect, so it can be switched to object storage in S-018 without stale caches. |
| Someone later adds `crossOrigin`, Web Audio, a strict CSP or COEP → silent breakage in the deploy only | Recorded in ADR-0009 amendment and §3. The live spec catches it when run. |
| The CI cannot prove real cross-origin playback (Playwright `page.route` only intercepts the first URL of a redirect, so the provider cannot be faked) | Redirect contract proven in CI (integration + `maxRedirects: 0` e2e). Real playback is proven by the opt-in live spec and the manual check in `/review-story`. |
| `scripts/` importing `src/server/domain/audio-source.ts` breaks the content CLI | The module is pure with no `server-only`. Task 2 is done only when `pnpm content` still runs. |
| Provider bandwidth etiquette (licensing C2/C4) | Browsers cache the mp3 (the provider sends `Last-Modified`). Single user, private deploy behind auth until S-018 resolves C4 (mirror or courtesy agreement). `ReviewSession` uses `preload="auto"`: acceptable for one user per the verdict. Follow-up candidate before any public release: switch it to `"metadata"`. Not changed here (out of scope). |
| Licensing C1 names "the catalog's `BSB.audioBaseUrl`" | The catalog keeps exposing that value, now imported from `BSB_AUDIO_BASE_URL`. Same constant, same single source, so C1 holds. |
| Referrer leak to the provider | The default `strict-origin-when-cross-origin` sends only our origin. Acceptable. |

### 8. Needs licensing review?
**Yes.** The story asks for it: `licensing-guardian` confirms that redirecting to openbible.com for the public-domain BSB recording is fine, and that the existing audio attribution is enough.

## Licensing
licensing-guardian, 2026-12-17. Not legal advice. All pages below were checked on 2026-12-17.

**Verdict: APPROVE WITH CONDITIONS.** Private v1: OK. Public release: OK on copyright, but streaming straight from openbible.com to many users needs either a courtesy permission or self-hosted copies (see C4).

| Item | Source | Terms link (checked 2026-12-17) | Conditions | Private v1 | Public release |
|------|--------|----------------------------------|------------|------------|----------------|
| BSB "david" chapter audio, played by redirecting the browser to the provider (hotlinking with Range requests) | `https://openbible.com/audio/david/` | [berean.bible/terms.htm](https://berean.bible/terms.htm), "Clarification 12-1-26": "All files offered for download via ... OpenBible.com ... are dedicated to the public domain. This includes (but is not limited to) audio files ... This notice replaces any copyright notices on those files." The [openbible.com](https://openbible.com/) and [audiobibles.htm](https://openbible.com/audiobibles.htm) pages say "All Resources are Public Domain / CC0" and link to the same terms page. [bereanbible.com/audio](https://bereanbible.com/audio/) says the BSB audio is "dedicated to the public domain (CC0 1.0)" ([CC0 deed](https://creativecommons.org/publicdomain/zero/1.0/)) | No copyright condition. Attribution is appreciated, not required. No site terms, usage policy or bandwidth guidance exist: no terms page on openbible.com, `/robots.txt` returns 404 on both `openbible.com` and `www.openbible.com`, and `/audio/` is a bare directory index. Nothing allows or forbids hotlinking. It is a matter of courtesy toward a small non-profit host, not of licensing. Conditions C1–C4 below | OK | OK if self-hosted. `NEEDS-PERMISSION` (courtesy) to keep hotlinking for many users |
| BSB text (unchanged, shown with the audio) | `bereanbible.com/bsb.txt` | [berean.bible/terms.htm](https://berean.bible/terms.htm): dedicated to the public domain on 30 April 2023, "All uses are freely permitted" | Using the Berean name is requested for verbatim use (we show the verbatim text). The suggested credit line is already shown. This story does not change the text | OK | OK |
| Spanish mirror translation (derived work) | Our pipeline (ADR-0004) | Same terms page: "Derivative works may potentially be copyrighted by other publishers", with no restriction | Not affected by this story. The AI-translation notice stays visible | OK | OK |

### Narrator identity
The "david" folder is not explained anywhere. [bereanbible.com/audio](https://bereanbible.com/audio/) names only Bob Souer, Barry Hays and Jordan Gilbert, and [audiobibles.htm](https://openbible.com/audiobibles.htm) names no narrator. YouVersion listings ([example](https://bible.com/audio-bible-app-versions/3034)) credit Barry Hays, but that is the "hays" recording, which differs from our text (ADR-0003). It is still unknown whether the "david" voice is human or synthetic. The public-domain notice covers every audio file offered on OpenBible.com, so this does not change the verdict. **Do not name a narrator** in the UI.

### Attribution (question 3)
The Reader footer shows `version.attribution` and the stored `chapter.audio.attribution` (`src/server/services/content.ts`, `src/components/player/Reader.tsx`). Both are still correct after the redirect, because the bytes still come from OpenBible.com, the same recording. No change is required. Exact texts, unchanged:
- `The Holy Bible, Berean Standard Bible, BSB is produced in cooperation with Bible Hub, Discovery Bible, OpenBible.com, and the Berean Bible Translation Committee. This text of God's Word has been dedicated to the public domain.`
- `Audio: Berean Standard Bible, grabación "david". Public domain. Source: OpenBible.com.`

Optional, outside this story: the audio line mixes Spanish ("grabación") with English. A fully Spanish version would read `Audio: Berean Standard Bible, grabación "david". Dominio público. Fuente: OpenBible.com.` Changing it would mean editing chapter documents, which AC6 forbids, so it belongs in a follow-up.

### Conditions
- **C1 — Local first, redirect only as a fallback (AC1/AC2).** The redirect is temporary (307/302), and its target is always the catalog's `BSB.audioBaseUrl` plus a validated file name (AC4). Do not open a second provider path.
- **C2 — Be light on their server.** No prefetching or warming of other chapters, no HEAD checks (already decided), and the audio element keeps `preload="none"` or `"metadata"`, never `"auto"` across many chapters. Checked 2026-12-17: the Reader uses `preload="metadata"` (`Reader.tsx:181`), which is fine. The review session uses `preload="auto"` on its single audio element (`ReviewSession.tsx:169`). That may pull a whole chapter mp3 (about 8.5 MB) from openbible.com per card. It is acceptable for one user, but revisit it before C4. A short public cache on the redirect is fine. Do not script bulk downloads from the deployed app.
- **C3 — No proxying or re-hosting in this story** (already out of scope). Re-hosting would be allowed by the licence, but it belongs to S-018.
- **C4 — Public release blocker (record in S-018).** Before the app is open to the public or to many users, choose one:
  (a) copy the aligned "david" mp3s to our own object storage or CDN. This is allowed (public domain or CC0, "All uses are freely permitted"). The file must be byte-identical to the one the timings were aligned to. This is the preferred option. Or
  (b) send the courtesy request below and keep hotlinking only if OpenBible agrees.
  Until then, a deployed instance must stay private and behind auth (S-018), so traffic stays at single-user level.
- **C5 — Provenance and docs.** ADR-0009 (AC7) should note that the remote fallback depends on openbible.com staying available and that no usage policy exists. The licence evidence is this section and the S-000 Licensing section.

### Draft courtesy email (not sent; for the owner, only if C4(b) is chosen)
Send it through the contact form at https://berean.bible/contact.htm. No email address is published.

> Subject: Courtesy question — streaming BSB "david" audio from openbible.com in a free English-learning app
>
> Hello,
>
> I am a solo developer building a free, non-commercial, open-source web app that helps Spanish speakers learn English by listening to the Berean Standard Bible while reading the English text with a Spanish translation. We use the BSB text and the "david" chapter recordings (e.g. https://openbible.com/audio/david/BSB_43_Jhn_003_D.mp3), and we have aligned verse timings to those files.
>
> We understand from https://berean.bible/terms.htm that these files are dedicated to the public domain, and we credit "Bible Hub, Discovery Bible, OpenBible.com, and the Berean Bible Translation Committee" and OpenBible.com as the audio source in the app.
>
> Our question is about bandwidth. Would you be comfortable with the app's users streaming the mp3 files directly from openbible.com (a link to your URL, with normal seeking), or would you prefer that we host our own copies? We are happy to self-host if that is kinder to your servers, and we will stop linking at any time on request.
>
> Could you also tell us who narrates the "david" recording, so that we can credit it correctly?
>
> Thank you for making the BSB freely available.
>
> Kind regards,
> [owner name]

## Gate 2 decisions (owner, 2026-12-17)
- Plan approved as written: 307 redirect with `Cache-Control: public, max-age=3600`; base URL moves to `src/server/domain/audio-source.ts` and the catalog imports it.
- AC3 is covered by the opt-in live e2e (`E2E_LIVE=1`) plus the manual check, not by CI.
- Existing S-003 test changes: a missing or empty local file now expects 307 instead of 404.
- ADR-0009 Amendment 1 accepted; ADR-0009 status set to Accepted.
- Licensing C1–C5 accepted. C4 recorded on S-018 in the backlog. Follow-up S-025 (review session `preload="auto"`) added as seed.

## Test map
Statuses updated at review 2026-12-17 (all suites green). Legend: RED = fails for the right reason before Task 2; GREEN-PIN = already passes, pins behavior that must not regress; LIVE = opt-in, not run in CI; MANUAL = Task 4; REVIEW = code-reviewer.

| AC | Test | Status |
|----|------|--------|
| AC1 | `tests/integration/audio.test.ts` :: S-024 remote fallback > AC1 serves the whole local file from disk, with no redirect | PASS (2026-12-17) |
| AC1 | same > AC1 serves the requested bytes of the local file, with no redirect | PASS (2026-12-17) |
| AC1 | `tests/e2e/audio.spec.ts` :: AC1 a local file is served from disk, with no redirect | PASS (2026-12-17) |
| AC2 | integration > AC2 redirects a missing local file to the original recording | PASS (2026-12-17) |
| AC2 | integration > AC2 redirects a Range request for a missing file instead of answering 206 or 416 | PASS (2026-12-17) |
| AC2 | integration > AC2 redirects empty.mp3 / dir.mp3 (2 cases) | PASS (2026-12-17) |
| AC2 | `tests/e2e/audio.spec.ts` :: AC2 a chapter with no local file redirects to the original recording | PASS (2026-12-17) |
| AC2 | `tests/unit/audio-source.test.ts` :: AC2 declares the openbible base URL | PASS (2026-12-17) |
| AC3 | `tests/e2e/audio-remote.live.spec.ts` :: AC3 @live plays, seeks and repeats a verse through the redirect | LIVE: green 2026-12-17 after narrowing the alert locator to the Reader's error text (the empty Next route announcer also has `role=alert`) |
| AC3 | manual: real John 3, empty `AUDIO_DIR`, ear check, DevTools 307 then 206 | MANUAL (Task 4): 307 then 206 and sync-by-currentTime verified 2026-12-17; ear check left to owner |
| AC4 | integration > AC4 answers 404 without a redirect for 12 names (`../x.mp3`, `a.mp3.evil`, `%2f`, `%2fx.mp3`, `http://evil.com/x.mp3`, `//evil.com/x.mp3`, `x.wav`, `secret.txt`, `a.MP3`, `.mp3`, `a b.mp3`, `""`) | PASS (2026-12-17) |
| AC4 | integration > AC4 always points at the declared provider, whatever the request says | PASS (2026-12-17) |
| AC4 | `tests/unit/audio-source.test.ts` :: AC4 builds a URL on the declared host and path (3), AC4 refuses 5 hostile names, AC4 keeps one source of truth for the catalog | PASS (2026-12-17) |
| AC4 | `tests/e2e/audio.spec.ts` :: AC4 `..%2fx.mp3` and `x.wav` are a 404 with no redirect | PASS (2026-12-17) |
| AC5 | integration > AC5 redirects an unknown chapter without asking the provider (fetch not called) | PASS (2026-12-17) |
| AC5 | `tests/component/reader.test.tsx` :: AC5 shows the audio error when the audio element fails, and the page keeps working | PASS (2026-12-17) |
| AC6 | `tests/unit/repo-hygiene.test.ts` :: AC6 keeps .data/ gitignored; AC6 tracks no mp3 file in git | PASS (2026-12-17) |
| AC7 | ADR-0009 amendment + `docs/architecture.md` | REVIEW: docs verified present (ADR-0009 Amendment 1, `docs/architecture.md` 307 line); code-reviewer confirms |

## Handoffs
### qa-engineer — 2026-12-17
- Changed (tests only, no product code): `tests/integration/audio.test.ts` (new `S-024 remote fallback` describe, plus fixtures `BSB_43_Jhn_003_D.mp3` and a `dir.mp3` directory), `tests/unit/audio-source.test.ts` (new), `tests/unit/repo-hygiene.test.ts` (new), `tests/component/reader.test.tsx` (one AC5 test), `tests/e2e/audio.spec.ts` (new), `tests/e2e/audio-remote.live.spec.ts` (new, `@live`), `tests/e2e/server.ts` (when `E2E_LIVE` is set it also publishes `TEST:JHN.3`, whose audio is `/api/audio/BSB_43_Jhn_003_D.mp3`, not in `AUDIO_DIR`).
- S-003 test change (agreed at Gate 2): in `S-003 AC4 audio playback`, `missing.mp3` and `empty.mp3` were removed from the 404 table, because AC2 now makes them 307. They are covered by the S-024 redirect tests (a missing file, plus `empty.mp3` and `dir.mp3`). `secret.txt`, `../a.mp3`, `..\\a.mp3`, `%2e%2e/a.mp3` still expect 404.
- Red results (Node 24.24.0, `node_modules/.bin/vitest run`): 215 tests collected in the suites that load, 209 pass, 6 fail, plus 1 suite that cannot load. The 6 failures are all in `tests/integration/audio.test.ts` (5 are "expected 404 to be 307", 1 is "expected null to be the provider URL"). `tests/unit/audio-source.test.ts` fails to load with "Cannot find package '@/server/domain/audio-source'" (10 tests do not run). Playwright (`playwright test`): 15 tests, 13 pass, 1 skipped (live), 1 fails: `audio.spec.ts` AC2 "Expected: 307, Received: 404". All other pre-existing tests pass.
- How to verify: run vitest and playwright as above. After Task 2 every S-024 test should be green. The live spec is run with `E2E_LIVE=1 playwright test --grep @live` (Task 4).
- Open issues for backend-dev:
  - `tsc --noEmit` and `next build` fail until `src/server/domain/audio-source.ts` exists, because the unit test imports it. This is expected red, and it also means `pnpm e2e` cannot build until Task 2. To get the e2e red result, I moved the test file aside during `next build` and put it back.
  - The unit test imports `../../scripts/content/catalog` to check that `BSB.audioBaseUrl === BSB_AUDIO_BASE_URL`.
  - `remoteAudioUrl` must throw for `../x.mp3`, `..\\x.mp3`, `//evil.com/x.mp3`, `http://evil.com/x.mp3` and `a/../../x.mp3`, and accept `A_b-9.mp3`.
  - Environment: Node 20 (the default here) cannot run the UI project (undici error) and crashes the vitest error summary (`Map.groupBy`). Use Node 24 (`/c/Users/USER/AppData/Local/nvm/v24.24.0`). `tsx` must be on PATH for Playwright (`node_modules/.bin`).
  - Atlas safety: the Playwright server (`tests/e2e/server.ts`) sets `MONGODB_URI` to its own mongodb-memory-server before any DB call, and Next inherits it, so `.env.local` is never used. I also built with `MONGODB_URI=mongodb://127.0.0.1:1` so the build could not reach Atlas. The new live fixture goes to the same memory DB.
  - Plan note for the owner: the Reader's error copy (`es.player.audioError`) says "Revisa que el archivo esté en .data/audio", which is misleading in a deploy where the provider fails (AC5). The test only matches `/No se pudo cargar el audio/`, so the copy can change without breaking it. It is not in the plan.

### backend-dev — 2026-12-17
- Task 2 done. New `src/server/domain/audio-source.ts` (`BSB_AUDIO_BASE_URL`, `remoteAudioUrl`; pure, no server-only). `src/server/services/audio.ts`: a missing, empty, non-file or unreadable file now returns 307 with `Location` and `Cache-Control: public, max-age=3600`; invalid names still 404 before any fs access; local responses unchanged; doc comment cites ADR-0009 Amendment 1. `scripts/content/catalog.ts` uses `BSB_AUDIO_BASE_URL` through a relative import; the content CLI still starts (prints usage). No `src/` file imports `scripts/`.
- Hardening beyond the plan: `remoteAudioUrl` also rejects names containing `/ \\ : ? # %`, because the origin and path checks alone accept `//evil.com/x.mp3` (concatenated path equals the prefix plus the file).
- No routes, collections or indexes changed; no storage impact. Tests unchanged.
- Checks: `tsc --noEmit` OK; `eslint` 0 errors (4 warnings in an unrelated .github file); `vitest run` 225/225; `next build` (MONGODB_URI=mongodb://127.0.0.1:1) then `playwright test` 14 passed, 1 skipped (live).

### backend-dev (docs) — 2026-12-17
- Task 3 (AC7) done, docs only. `docs/architecture.md`: the `GET /api/audio/[file]` line now says local files are served with ranges (200/206), a valid name with no usable local file gets a 307 to openbible.com, invalid names 404; the object-storage open question now asks whether to mirror files for a public release (S-018), not whether audio works.
- `docs/adr/0009-audio-hosting-v1.md` Amendment 1 checked against `audio-source.ts` and `audio.ts`. Fixed two divergences (status line untouched): "no non-empty local file" now lists missing, empty, non-regular or unreadable; added that `remoteAudioUrl` also throws for names containing `/ \ : ? # %` and off-origin results. The rest (307, `Cache-Control: public, max-age=3600`, constant base URL, 404 without redirect, no HEAD check) matches.
- Grep of `docs/` (excluding this story) found no other "missing audio is 404" or "audio is local-only" statement. Left as is: ADR-0009 original body (line 20 still says a serverless deploy needs object storage, followed by a pointer to the amendment), ADR-0008 (provider URL or object storage, still true), S-003 story (historical AC, superseded by S-024).
- No code or tests changed; no checks run beyond reading the code.

### qa-engineer (verification) — 2026-12-17
- Task 4 done: see `## QA`. Real app shows 307 then 206 from openbible.com, play and seek work, highlight follows currentTime, no error shown.
- Defect in committed test: `tests/e2e/audio-remote.live.spec.ts` uses `getByRole("alert")`, which also matches Next's empty route announcer, so the live spec fails. Narrow it to `p[role=alert]`. I did not edit it (instructed not to modify committed tests).
- Owner still needs to check by ear that highlight matches audio on a real chapter.

### orchestrator — 2026-12-17
- Fixed the live spec defect found in Task 4: the two "no alert" assertions now filter on the Reader's error text (`No se pudo cargar el audio`), because Next's empty route announcer also has `role="alert"`. `E2E_LIVE=1 playwright test --grep @live`: 1 passed.
- Full local checks on Node 24: typecheck OK; eslint 0 errors (4 warnings in the unrelated `.github/modernize` tooling); prettier clean on src/scripts/tests; vitest 225/225 (17 files); `next build` OK with a dummy `MONGODB_URI` so it cannot reach Atlas; playwright 14 passed, 1 skipped (live).
- Open for the owner: the Reader error copy (`es.player.audioError`) still says to check `.data/audio`, which is misleading on a deploy. Not changed here (not in the plan).

## Review
(code-reviewer, 2026-12-17) Diff reviewed: `git diff story/S-011-songs...HEAD` (commit 41e7d69), plus the uncommitted status change (`in-progress` → `in-review`) in this story and `backlog.md`.

**Verdict: APPROVE**

Verification I ran (no Atlas access): `vitest run` on the 4 touched suites, 66/66 passed; `tsc --noEmit` OK. I also ran `next start` on the current build with `MONGODB_URI=mongodb://127.0.0.1:1` and an empty `AUDIO_DIR`. Through real Next routing, `GET` and `HEAD /api/audio/BSB_43_Jhn_003_D.mp3` (with and without `Range`) both answered `307`, `location: https://openbible.com/audio/david/BSB_43_Jhn_003_D.mp3`, `cache-control: public, max-age=3600`. Next does not overwrite the header. `..%2fx.mp3` and `%2F%2Fevil.com%2Fx.mp3` both answered `404` with no `location`. I stopped the server afterwards.

Checklist summary:
- **Traceability:** every change maps to the Plan's §1 table. Nothing unrelated.
- **Open redirect (AC4):** `SAFE_NAME` (`/^[A-Za-z0-9_-]+\.mp3$/`) runs before any fs access or URL building. `remoteAudioUrl` adds a character deny-list, an exact origin check and an exact `pathname === "/audio/david/" + file` check. The target never comes from the request (no Host, query or env var), and an integration test with hostile `Host`/`X-Forwarded-Host` headers pins this. The `remoteAudioUrl` throw cannot be reached from the route, because `SAFE_NAME` is stricter. That is acceptable as defense in depth.
- **307 headers:** match Plan §3 and Gate 2. The code uses `new Response(null, …)`, not `Response.redirect()`. Local responses keep `private, max-age=3600` (AC1 test). Confirmed through real Next above.
- **Import direction:** `src/server/domain/audio-source.ts` has no imports and no `server-only`. `scripts/content/catalog.ts` imports it by relative path. `grep "scripts/" src` returns nothing, so no `src/` → `scripts/` edge exists. `cli.ts:99` still builds the ingest URL from `BSB.audioBaseUrl`: one source of truth (unit test).
- **S-003 test changes:** only `missing.mp3` and `empty.mp3` left the 404 table, as agreed at Gate 2. They are re-asserted as 307 with the exact `Location`, and `dir.mp3` was added. All traversal and wrong-extension cases are kept and widened (12-name AC4 table). Nothing was weakened.
- **e2e server vs Atlas:** `tests/e2e/server.ts` sets `MONGODB_URI` (memory server) and `MONGODB_DB=e2e` before any DB call. `client.ts` reads the env lazily inside `getDb()`, so the hoisted imports cannot pick up another URI. The spawned `next start` inherits `process.env`, and Next's env loading never overrides a variable that is already set, so `.env.local` cannot redirect the server to Atlas. The live fixture goes to the same memory DB.
- **Live alert filter:** `getByRole("alert").filter({ hasText: /No se pudo cargar el audio/ })` matches the Reader's real `<p role="alert">{es.player.audioError}</p>` (`Reader.tsx:198-199`, set by `onError`). It ignores the empty Next route announcer, so it still detects a real audio failure. See finding 2 for the coupling to the copy.
- **Golden rules / ADR-0008:** no content invented, no document or schema changes, no binaries in MongoDB or git (AC6 tests), no new env var or secret, no index needed (no new query). The licensing verdict is respected (C1 temporary redirect from the constant, C2 no HEAD or prefetch, C3 no proxy, C4/C5 recorded in the backlog and the ADR).
- **Docs (AC7):** ADR-0009 Amendment 1 matches the code: local first, 307, the exact cache header, constant base, 404 for invalid names, the builder's deny-list, no HEAD check, the provider's 404 reaching the Reader. It records the trade-offs (depends on openbible availability, uses their bandwidth and not ours, 1 h stale redirect, CORS/CSP/COEP constraints) and what S-018 still decides. `docs/architecture.md` is updated too.

Findings (none blocking):

1. **minor**, `src/i18n/es.ts:49` (shown by `Reader.tsx:199` and `ReviewSession.tsx:182`). The copy "Revisa que el archivo esté en .data/audio y recarga la página." gives a developer instruction that is wrong once the app is deployed and the provider fails (the AC5 path). **Opinion on the open item:** AC5 asks for the Reader's *existing* "audio not available" state, so the current behavior meets AC5 as written, and the copy change is not required for this story. Still, S-024 is what makes this message reachable in a deploy, so the copy is now misleading. Fix: either fold a one-line copy change into this PR, or record it as a follow-up that must land before or with S-018 (deploy). Suggested copy: "No se pudo cargar el audio. Recarga la página o inténtalo más tarde." The component test (`/No se pudo cargar el audio/`) and the live spec keep passing as long as that prefix stays. I recommend the follow-up route, because the plan did not include it and the owner should approve the learner-facing copy.
2. **nit**, `tests/e2e/audio-remote.live.spec.ts:19,37`. The alert filter hard-codes the copy prefix. If finding 1 changes the prefix, the filter matches nothing and the "no error" assertion passes vacuously. Fix: import `es` from `src/i18n/es.ts` and filter on `es.player.audioError`, or keep the prefix stable in finding 1. The component test at `tests/component/reader.test.tsx:222` has the same coupling, but there a changed prefix makes the test fail loudly.
3. **nit**, `docs/adr/0009-audio-hosting-v1.md:21`. "(Proposed change in the amendment below …)" is stale now that Amendment 1 is accepted (status line 3). Fix: "(Superseded by Amendment 1: with the remote fallback, a deploy without local files still plays audio.)"
4. **nit**, `docs/architecture.md:43`. The line says local recordings live "in `.data/audio/`". The handler reads `AUDIO_DIR` first (`src/server/services/audio.ts:17-18`). Fix: "in `AUDIO_DIR` (default `.data/audio/`)".
5. **nit**, `tests/e2e/server.ts:30-36`. The live fixture `TEST:JHN.3` reuses the JHN.1 verses (`data-ref="JHN.1.2"` in the live spec, line 28). This works, but a reader may find it confusing. Fix: add a short comment, or map the verse refs to `JHN.3.*`.
6. **nit**, story structure. The "orchestrator — 2026-12-17" note sits inside `## Plan` §6 (line 175), and "Review focus" splits §6 from §7. Fix: move the orchestrator note under `## Handoffs`. Also commit the pending `in-review` status change in this file and `backlog.md` with the PR.

AC coverage: AC1 (integration + e2e), AC2 (integration + e2e + unit), AC3 (live spec green + manual 307→206 recorded in `## QA`; the ear check is left to the owner, as Gate 2 accepted), AC4 (integration + unit + e2e), AC5 (integration + component), AC6 (repo-hygiene tests + no repository/schema diff), AC7 (confirmed above).

### Fix loop 1 (orchestrator, 2026-12-17)
- Nits 2–6 fixed: the live spec filters on `es.player.audioError` imported from `src/i18n/es.ts`; ADR-0009 Consequences now say "Superseded by Amendment 1"; `docs/architecture.md` names `AUDIO_DIR` (default `.data/audio/`); `tests/e2e/server.ts` comments that the live fixture reuses JHN.1 verses; the orchestrator note moved under `## Handoffs`.
- Finding 1 fixed at the owner's request (Gate 3): `es.player.audioError` is now "No se pudo cargar el audio. Recarga la página o inténtalo más tarde." Re-run: typecheck OK, eslint 0 errors, vitest 225/225, build OK, `E2E_LIVE=1 playwright test` 15/15.
- Re-run: typecheck OK, prettier clean, `E2E_LIVE=1 playwright test` 15/15 passed.
- Not run: `security-review` (its diff base would be `main`, which lacks every earlier story) and `code-review:code-review` (no PR, since the repo has no GitHub remote). The code-reviewer checked the open-redirect and header behaviour directly against a running server.

## QA
(qa-engineer) Verification run 2026-12-17, Chromium 160.0.8195.19, Playwright 1.66.0, Windows 11.

**Verdict for AC3/AC5 live verification: PASS with one test defect to fix (see below). By-ear sync not verified.**

1. `E2E_LIVE=1 playwright test --grep @live` after `MONGODB_URI=mongodb://127.0.0.1:1 next build`: **FAIL as committed**. `tests/e2e/audio-remote.live.spec.ts:18` asserts `getByRole("alert")` has count 0, but Next.js renders an empty route announcer with `role="alert"` (page snapshot: `- alert` with no text), so the count is 1 even when nothing failed. Playback itself had already advanced (`currentTime > 0.5` passed). A temporary copy with the locator narrowed to `p[role=alert]` (the Reader's own error paragraph) **passed** (play, seek to verse 2, aria-current, repeat window 3.3 to 5.8 s, no error). Temp copy deleted; committed spec not modified. Fix for the owner or `qa-engineer`: use `page.locator("p[role=alert]")` (or filter by non-empty text) in the three alert assertions.
2. Real app, real data (MongoDB Atlas, read-only), `AUDIO_DIR` = empty folder, `next dev -H 127.0.0.1 -p 3200`, `/read/BSB/JHN.3`:
   - Network chain: `307 GET /api/audio/BSB_43_Jhn_003_D.mp3 (Range: bytes=0-)`, then `206 GET https://openbible.com/audio/david/BSB_43_Jhn_003_D.mp3`, plus follow-up 206 range requests (bytes=65536-, bytes=3571712- on seek). AC3 and AC5 chain confirmed.
   - Play: currentTime 2.9 s after 4 s, not paused.
   - Clicking "Escuchar versiculo" 10, 20, 30: currentTime 77.8, 160.1, 243.0 s, still playing, and the `aria-current` verse was 10, 20, 30 respectively (highlight follows currentTime). Setting `currentTime = 150` directly also seeked (151.2 s).
   - No `p[role=alert]` (audio error message); the only `role=alert` is the empty Next route announcer.
   - Only POST seen was Next's dev `__nextjs_original-stack-frames`; no mining, grading or other mutation was performed. Dev server stopped by PID; scratch scripts live in the scratchpad, not committed.
3. Not verified: by-ear match of highlight to the heard audio, and repeat-a-verse on the real data (covered only by the fixture live spec). Left to the owner.

### QA review run (qa-engineer, 2026-12-17, Node 24.24.0, Windows 11)
Commit 41e7d69. No command touched the production DB (build used `MONGODB_URI=mongodb://127.0.0.1:1`; Playwright uses its own mongodb-memory-server).

| Check | Result |
|-------|--------|
| `next typegen && tsc --noEmit` | OK |
| `eslint` | 0 errors, 4 warnings (unrelated `.github/modernize` tooling) |
| `vitest run` | 17 files, 225/225 passed |
| `next build` | OK |
| `playwright test` | 14 passed, 1 skipped (the `@live` spec, opt-in) |
| `E2E_LIVE=1 playwright test --grep @live` | 1 passed (play, seek, repeat verse through the real redirect to openbible.com) |

AC coverage: AC1, AC2, AC4, AC5, AC6 each map to passing integration, unit, e2e or component tests (see Test map). AC3 is covered by the live spec (green) plus the manual check recorded above (307 then 206, highlight follows currentTime). AC7: ADR-0009 Amendment 1 and the `docs/architecture.md` line exist; final confirmation is the code-reviewer's. AC6: `git ls-files "*.mp3"` is empty and the hygiene tests pass; no repository/publish code changed.

Test quality: every S-024 test is named `AC<n> ...`. Default run uses no live network (AC5 asserts `fetch` is never called; e2e uses `maxRedirects: 0`; the live spec is skipped unless `E2E_LIVE=1`). Fixed data, no clock or random use. The earlier live spec defect (empty Next announcer `role=alert`) is fixed and green.

Remaining, not blocking: by-ear check that highlight matches audio on real John 3 is left to the owner (AC3 manual). The Reader error copy still mentions `.data/audio` (owner follow-up noted above).

**QA verdict: PASS** (all automated suites green, every AC mapped to a passing test or recorded review/manual check).
