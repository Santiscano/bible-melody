---
id: S-018
title: Login and admin role (every page requires a session; only admins add songs)
type: feature        # feature | spike | chore | bug
status: in-review           # draft | approved | planned | plan-approved | in-progress | in-review | done | blocked | dropped
size: L              # S | M | L
epic: Scale & polish
depends_on: [S-038]
adrs: [ADR-0014 (Proposed: authentication and sessions), ADR-0013 (proposed to be superseded by ADR-0014), ADR-0010 (bearer token kept, unchanged)]
needs: []            # no learning-designer: decks stay on OWNER_ID. security-review recommended at /review-story.
created_at: 2026-12-22
---

# S-018 — Login and admin role (every page requires a session; only admins add songs)

## User story
As the owner of the app (Como estudiante / administrador), I want to sign in with my email and password and have the
whole app, including audio and every endpoint, locked behind that session, with only admins allowed to add songs,
so that nobody who reaches the server can read my content, spend my LRCLIB/Gemini quota or add songs.

## Context
- Today nothing has auth. Production is currently reachable without login (the whole dashboard, `/api/audio/[file]`, the Reader,
  the review session). The vision says v1 is private and single-user; S-024 licensing C4 says a deployed instance must stay
  private and behind auth until the mp3 hosting question is resolved.
- ADR-0013 gated "add a song" with the env flag `SONGS_ADD_FROM_BROWSER=yes` and explicitly says S-018 replaces it with a
  real check in the same gate function before any public deploy. S-038 AC10 ("Not usable by anyone else") is the behavior
  being re-implemented with a role instead of a flag.
- Owner's request: "arranquemos entonces con el login, creando la pantalla de login y que todo este dashboard tenga que estar
  autenticado", with a users table and an admin-only role for creating songs. This story is **slice 1** of that plan; basic-user
  registration and per-user decks are the next story (see Out of scope).
- Learning data (deck, reviews, progress) stays on the existing `OWNER_ID`. Multi-user is out of v1 scope in `docs/vision.md`
  ("the data model must not prevent it"); this story only adds identity and a role, not per-user data.
- The old S-018 backlog line also bundled "deploy (ADR: hosting)". Deploy/hosting is **not** in this slice (see Open questions).
- Method check: login screen and error copy are plain UI, no grammar or vocabulary content; no conflict with Natural Acquisition.

## Acceptance criteria

AC1 — Users exist with a unique email and a role
Given the application database
When a user record is stored
Then it has an email (unique, case-insensitive), a password hash, a role that is exactly `admin` or `user`, and a creation date
And a second user with the same email (any letter case) is rejected, and the stored role can never be any other value

AC2 — First admin is created by a local script, never from the UI
Given no users exist and the owner runs the local ops command with an email and a password
When the command finishes
Then one user with role `admin` exists and can sign in
And no page, route handler or server action can create a user or an admin (there is no registration form in this story)
And running the command again with an existing email does not create a duplicate and does not change that user's password or role unless an explicit flag is given

AC3 — Login screen (Spanish) and successful sign-in
Given a visitor without a session opens the login screen
When they enter a valid email and password and submit
Then a session starts, they land on the dashboard home (or on the validated "return to" page, see AC9), and the sidebar shows a "Cerrar sesión" control
And the login form has labelled fields, shows a pending state while submitting and is usable on mobile and with the keyboard only

AC4 — Unauthenticated page requests go to login
Given a visitor without a valid session
When they request any page of the app (home, Reader, review session, songs, `/songs/new`, etc.)
Then they are redirected to the login screen and no learner content (verses, translations, lyrics, card text) is in the response
And the login screen is the only page reachable without a session

AC5 — Unauthenticated API calls and actions are refused
Given a request without a valid session (and without the bearer token, if that path is kept, see Open questions)
When it reaches any route handler (including `/api/audio/[file]`) or any server action (review grading, mining a verse, song actions)
Then it is refused (401 for handlers, an error result for actions), nothing is read from or written to the database, and no redirect to the original content is returned
And this is covered by a test that lists every route handler and server action so a new one cannot ship unprotected

AC6 — Chapter audio works with a session
Given a signed-in user in the Reader or the review session
When the audio element requests `/api/audio/[file]` (including range requests when seeking)
Then the browser sends the session cookie, audio plays and seeks as before (S-024 behavior unchanged) and the highlighted verse still matches
And the same URL requested without a session is refused (AC5)

AC7 — Only admins can add songs
Given a signed-in user with role `admin`
When they open `/songs/new` or `/songs/new/[id]` and submit the form or use the retry actions
Then it works exactly as in S-038 (same validation, same ingestion and translation flow)
And given a signed-in user with role `user`, opening those pages shows a Spanish "no disponible" message without the form, and the server actions return a refusal before reading input, writing, or calling out (no LRCLIB, YouTube or Gemini request)
And the "Agregar canción" sidebar link is shown only to admins

AC8 — The env flag is replaced by the role
Given `SONGS_ADD_FROM_BROWSER` is set to `yes` or is absent
When any user (or none) tries to add a song
Then the variable has no effect: only the admin role decides (AC7)
And ADR-0013 is marked superseded and `SONGS_ADD_FROM_BROWSER` is removed from `.env.example`, the docs and the e2e server setup

AC9 — Safe "return to" after login (negative)
Given a visitor sent to login from a protected page
When the return path is `/songs/new`, an external URL (`https://evil.com`), a protocol-relative URL (`//evil.com`), a backslash form (`/\evil.com`) or an encoded variant
Then only a same-origin relative path is honored; anything else lands on the dashboard home
And no response ever redirects to another origin

AC10 — Generic login error, no user enumeration (negative)
Given a wrong password for an existing email, and an email that does not exist
When each is submitted
Then both show the same Spanish message ("Correo o contraseña incorrectos") with the same HTTP status and no hint of which part was wrong
And response timing does not reveal whether the email exists (the hash check runs in both cases)

AC11 — Login rate limiting (negative)
Given repeated failed sign-ins for the same email or from the same source (threshold and window decided at planning)
When the limit is exceeded
Then further attempts are refused with a Spanish "demasiados intentos, espera unos minutos" message, even with the correct password, until the window passes
And a successful sign-in after the window works, and the limit survives a server restart or multiple instances only to the extent decided at planning

AC12 — Passwords are never stored or logged in plain text
Given any stored user record, log line, error response or client payload
Then no plain-text password appears; only a salted, slow password hash is stored
And the minimum password length for the ops command is enforced (value decided at planning)

AC13 — Session cookie is hardened
Given a successful sign-in
When the response sets the session cookie
Then the cookie is `httpOnly`, `sameSite` (Lax or stricter), `secure` whenever the app is served over HTTPS, scoped to the app path, with an expiry (duration decided at planning)
And the cookie value is opaque (no password, hash or role in readable form) and cannot be forged or its role edited by the client

AC14 — Logout invalidates the session
Given a signed-in user
When they press "Cerrar sesión"
Then the cookie is cleared and the session no longer works server-side: replaying the old cookie on any page, handler or action is refused (AC4, AC5)
And logout is a POST/action, not a GET link that a third-party page can trigger

AC15 — Role and user are re-checked on the server (negative)
Given a signed-in user whose role is changed or whose record is deleted after the session started
When their next request arrives
Then the current stored role decides access (a demoted admin loses `/songs/new` immediately; a deleted user is signed out)

AC16 — Learning data is unchanged
Given a signed-in admin or user
When they review cards, mine verses or open the progress views
Then the data shown and written is the same `OWNER_ID` data as before this story (no migration, no per-user split), and existing review, Reader and songs behavior is unchanged apart from needing a session

## Out of scope
- Self-registration of basic users (role `user`, never `admin`) and any registration view. Next story (S-0XX, to be numbered). Pending the owner's choice between admin invite and open registration.
- Per-user decks, per-user progress and per-user review state (decks stay on `OWNER_ID`).
- Password reset by email, email verification, "remember me", social login, 2FA, user management UI (list, promote, delete).
- Deploy and hosting choice (the hosting ADR). This story must work on `localhost` and must not weaken anything for a later private deploy.
- Making the site public: that triggers S-024 licensing C4 and exceeds the Gemini risk acceptance (private v1 only, S-035). Not decided here.
- Changing the bearer-token scripts' contract beyond what the open question decides (S-034/S-035 behavior otherwise unchanged).
- Translating UI beyond the new login/refusal messages; no changes to lesson content or the stage ladder.

## Open questions
1. **Bearer token path.** `POST /api/songs` and `GET/POST /api/songs/[id]...` use `SONGS_API_TOKEN` (ADR-0010) for scripts. Options: (a) the token stays a valid alternative to a session for those endpoints only (scripts keep working, AC5 treats token as an accepted credential there); (b) those endpoints also require an admin session and the token is retired. Owner decision needed. This story assumes (a) until answered.
2. **Registration model for the next story.** Admin invite (private, keeps C4 and Gemini acceptance intact) or open registration (public access, triggers S-024 C4 and the S-035 risk limit)? Does not block this story.
3. **Deploy/hosting.** Is the deploy ADR split into its own story, or does the owner want it in this one? This story assumes it is split out.
4. **Rate-limit scope and persistence** (per email vs per source, in-memory vs MongoDB) and **session lifetime** (e.g. 7 vs 30 days): left to the architect, owner may veto at Gate 2.
5. **Existing data.** Confirm that nothing in the deck needs an owner link beyond `OWNER_ID` (learning-designer not needed because no card or scheduling behavior changes).
6. **Storage impact.** `users` and any session or rate-limit records are tiny; the architect notes the estimate in the plan (MongoDB budget rule).

<!-- Sections below are appended by agents during the workflow -->

## Plan
(architect, 2026-12-22)

Decision record: **ADR-0014 (Proposed)**, own email+password login, no new dependency. ADR-0013 is proposed to
be superseded by it (status note only; the owner accepts at Gate 2). ADR-0010 (bearer token) is unchanged.
Next.js docs read (`node_modules/next/dist/docs/`): `app/guides/authentication.md` (DAL, optimistic proxy, Server
Actions, Route Handlers), `app/guides/authentication-with-cache-components.md`, `app/guides/data-security.md`
(actions reachable by POST, Origin/Host check), `app/api-reference/file-conventions/proxy.md` + `middleware.md`
(renamed to `proxy.ts`, Node runtime, matcher, Server Functions skip, `unstable_doesMiddlewareMatch`),
`file-conventions/src-folder.md` (proxy inside `src/`), `functions/cookies.md` (set/delete only in Server Functions
and Route Handlers), `functions/connection.md`, `functions/redirect.md` (streaming redirect, 303 for actions),
`file-conventions/unauthorized.md` (experimental: not used).

### Decisions left to plan time (owner may veto at Gate 2)
| Topic | Decision | Why |
|-------|----------|-----|
| Session lifetime | **30 days, absolute, not sliding.** Cookie `expires` = session `expiresAt`. | One user on own devices; no write per request (sliding would write on every request). Logout and AC15 already revoke server-side. |
| Rate limit (AC11) | Failed logins counted in MongoDB `login_attempts`: **per email 5 failures / 15 min**, **per client address 20 failures / 15 min**. Window starts at the first failure; when a counter is at its limit every attempt (even correct) is refused until `resetAt`. Success clears the email counter only. | Survives restart and multiple instances (stored, atomic upsert). Address = first `x-forwarded-for` value (Next.js sets it from the socket when absent, `next/dist/server/base-server.js`); spoofable without a trusted proxy, so the email limit is the real guard. Missing address: only the email limit applies. |
| Minimum password | **15 characters**, maximum 128 (bounds hashing cost). No composition rules. | NIST SP 800-63B-4 single-factor guidance (https://pages.nist.gov/800-63-4/sp800-63b/passwords, checked 2026-12-22). |
| Hash | `node:crypto.scrypt` N=2^17, r=8, p=1, keylen 64, salt 16 B, `maxmem` 256 MiB, stored `scrypt$17$8$1$<salt>$<hash>`. | ADR-0014. |
| First-admin password input | `pnpm auth:create-admin --email <e>` prompts on the TTY with echo off, asks twice; `--password-stdin` reads one line from stdin for non-interactive use (`Get-Content pw.txt \| pnpm auth:create-admin ... --password-stdin`). Never argv, never env. The script prints only `created`, `unchanged` or `updated` with the email, never the password; refuses passwords under 15 or over 128 characters. `--update` sets the new password **and** role `admin` on an existing email and deletes that user's sessions; without it an existing email is left untouched (exit 0, `unchanged`). | AC2, AC12. |
| Bearer path | Kept, unchanged: `POST /api/songs`, `GET /api/songs/[id]`, `POST /api/songs/[id]/translation` accept **only** the token (sessions not accepted there). The proxy lets `/api/songs*` through so the handler answers its own 401. | Owner decision at Gate 1; least change. |
| Cookie | Name `bm_session`; value 32 random bytes base64url (43 chars); `httpOnly`, `sameSite: "lax"`, `path: "/"`, `expires`, `secure` when `x-forwarded-proto` is `https`. MongoDB keeps only `sha256(token)`. | AC13; no signing secret needed. |

### 1. Impacted areas
- **New** `src/proxy.ts`: optimistic check only (cookie shape, no database).
- **New** `src/server/auth/password.ts` (hash/verify, dummy hash for unknown emails), `session-token.ts` (token
  generate/hash, cookie options), `session.ts` (authoritative helper, below), `login.ts` (login service:
  rate limit, verify, create session), `src/lib/return-path.ts` (pure `safeReturnPath`).
- **Changed** `src/server/auth/songs-add-gate.ts`: `isSongsAddEnabled(env)` becomes
  `getSongsAddAccess(): Promise<"admin" | "forbidden" | "unauthenticated">` (same file, same call sites, ADR-0013's
  stated follow-up). `src/server/services/songs/browser.ts` uses it instead of the flag.
- **New** repositories `src/server/repositories/users.ts`, `sessions.ts`, `login-attempts.ts`; `src/server/db/collections.ts`
  (3 accessors), `src/server/db/indexes.ts` (indexes + `users` validator). `src/server/services/user.ts`: comment only
  (`OWNER_ID` stays, AC16).
- **New** `src/schemas/auth.ts` (Zod, below); `src/schemas/songs.ts` result codes.
- **Pages restructure (route group, URLs unchanged):** `src/app/layout.tsx` keeps only `<html>/<body>`, fonts, skip link.
  Sidebar layout and every learner page move to `src/app/(app)/` (`page.tsx`, `bible/`, `read/`, `review/`, `songs/`,
  their `loading.tsx` and `actions.ts`). Reason: the root layout today loads book and song titles for the menu; the
  login page must not render them (AC4).
- **New** `src/app/login/page.tsx` (+ `LoginForm` client component, `actions.ts` with `loginAction` and `logoutAction`).
- **Changed** every page content component, every `actions.ts`, `src/app/api/audio/[file]/route.ts`.
- `src/components/nav/Sidebar.tsx`: `viewer` prop, admin-only "Agregar canción", "Cerrar sesión" form.
- `src/i18n/es.ts`: login copy and refusal messages.
- **New** `scripts/auth/create-admin.ts`; `package.json` script `auth:create-admin`
  (`tsx --conditions=react-server --env-file=.env.local scripts/auth/create-admin.ts`).
- Tests: `tests/helpers/auth.ts` (new), `tests/e2e/server.ts`, `playwright.config.ts`, `tests/e2e/auth.setup.ts` (new),
  imports of moved action files in existing tests, `.gitignore` (`/tests/e2e/.auth/`).

### 2. Document model changes
New collections (no change to existing ones, no backfill, no migration of learning data):
```ts
// src/schemas/auth.ts
export const Role = z.enum(["admin", "user"]);
export const Email = z.string().trim().toLowerCase().email().max(254);
export const Password = z.string().min(15).max(128);           // ops command + login form (login: max only, see AC10)
export const UserDoc = z.object({
  _id: z.instanceof(ObjectId), email: Email, passwordHash: z.string().startsWith("scrypt$"),
  role: Role, createdAt: z.date(), updatedAt: z.date().optional(),
});
export const SessionDoc = z.object({                            // _id = sha256(token) hex, never the token
  _id: z.string().regex(/^[0-9a-f]{64}$/), userId: z.instanceof(ObjectId),
  createdAt: z.date(), expiresAt: z.date(),
});
export const LoginAttemptDoc = z.object({                       // _id = "email:<sha256 hex>" | "ip:<sha256 hex>"
  _id: z.string().regex(/^(email|ip):[0-9a-f]{64}$/), count: z.number().int().min(1), resetAt: z.date(),
});
export const SessionUser = z.object({ id: z.string(), email: Email, role: Role });   // what the app sees
export const LoginInput = z.object({ email: Email, password: z.string().min(1).max(128), next: z.string().max(512).optional() });
export type LoginResult = { ok: false; code: "invalidCredentials" | "rateLimited" | "invalidInput" | "serverError" };
// success redirects (no ok:true result)
```
Indexes and validator (in `ensureIndexes`, idempotent; `pnpm db:indexes` once on Atlas):
- `users`: `{ email: 1 }` unique with collation `{ locale: "en", strength: 2 }` (case-insensitive even for raw inserts;
  every email query passes the same collation). Collection validator `$jsonSchema` requiring `email`, `passwordHash`,
  `createdAt` and `role: { enum: ["admin","user"] }` (AC1 "can never be any other value", enforced by MongoDB).
- `sessions`: `{ expiresAt: 1 }` TTL `expireAfterSeconds: 0`; `{ userId: 1 }` (revoke all on `--update`). Lookups by `_id`.
- `login_attempts`: `{ resetAt: 1 }` TTL `expireAfterSeconds: 0`. Lookups by `_id`. Emails and addresses are stored
  hashed (no stored list of tried emails).
- Embedded vs referenced: session references `userId` and the user is re-read on every check (AC15 needs the current
  role; embedding the role would go stale).

### 3. Contract changes
- **Shared helper `src/server/auth/session.ts`** (`import "server-only"`; the only place that resolves a session):
  - `resolveSession(token: string | undefined, now: Date): Promise<SessionUser | null>`: no token or bad shape → `null`
    with **no database access**; else `_id` lookup of `sha256(token)` (projection `userId, expiresAt`), expired → null;
    user `_id` lookup (projection `email, role`); user missing → delete the session, null.
  - `getCurrentUser = cache(async () => resolveSession((await cookies()).get("bm_session")?.value, new Date()))`
    (React `cache` dedupes inside one render; never `use cache`/`use cache: private`, which would keep a stale role).
  - `requirePageUser(): Promise<SessionUser>`: `redirect("/login")` when null. `requireActionUser(role?: "admin")`:
    `{ ok: true, user } | { ok: false, code: "unauthenticated" | "forbidden" }`.
  - `requireRequestUser(request: Request): Promise<SessionUser | Response>`: parses the `Cookie` header of the request
    (route handlers stay testable with a plain `Request`); refusal = `401 { error: "unauthorized" }`, no redirect.
- **Proxy `src/proxy.ts`**, matcher `/((?!_next/static|_next/image|favicon.ico).*)`. Order: `/login` → next;
  `/api/songs` and below → next (handler checks the token); POST with `Next-Action` header → next (the action checks
  itself; a spoofed header only reaches the authoritative check); cookie `bm_session` with 43 base64url chars → next;
  `/api/*` → `401` JSON; anything else → `307 /login?next=<encoded pathname+search>`.
- **Pages**: every `(app)` page content component calls `await requirePageUser()` before any data read, inside its
  existing Suspense boundary (Cache Components: `cookies()` must be inside a boundary; already true because the pages
  call `connection()` there). The `(app)` layout menu loaders (`forMenu`) call `getCurrentUser()` first and return
  `null` without one, so no titles stream even if the page redirects late. `/songs/new` and `/songs/new/[id]` use
  `getSongsAddAccess()`: `user` role → existing `SongsAddUnavailable` without the form.
- **Server Actions** (each first line: `requireActionUser(...)`; refusal before parsing input, any read, write or fetch):
  `gradeCardAction`, `mineVerseAction`, `saveSongOffsetAction` → any role, refusal `{ ok: false, code: "unauthenticated" }`
  (added to `GradeResult`, `MineResult`, `SaveOffsetResult`). `addSongAction`, `retrySongAction`,
  `retryTranslationAction` → admin via `getSongsAddAccess()`; codes `"disabled"` replaced by
  `"unauthenticated" | "forbidden"` in `AddSongFromFormResult` and `SongRetryResult` (UI shows "no disponible").
  New `loginAction(prev, formData): Promise<LoginResult>` (public; success sets cookie and `redirect(safeReturnPath(next))`
  outside `try`) and `logoutAction(): Promise<void>` (POST via `<form action>`; deletes the session by hash if any,
  deletes the cookie, `redirect("/login")`; without a session: no database access, same redirect).
- **Login flow (AC10/11)**: validate input (invalid → `invalidCredentials`, same message) → check both counters
  (`rateLimited` if either is at its limit; checked before hashing, independent of whether the email exists) → find
  user by email → `verifyPassword(input, user?.passwordHash ?? DUMMY_HASH)` (always one scrypt run) → failure:
  increment both counters, `invalidCredentials` → success: clear email counter, insert session, set cookie. Same HTTP
  status for every failure (action result, 200). Logs: `[auth] login failed` / `rate limited` only, never email or password.
- **Route handlers**: `GET /api/audio/[file]` → `requireRequestUser(request)` first, then `audioResponse` unchanged
  (range 200/206 and 307 redirect to openbible.com only after the check). Songs handlers unchanged (bearer only).
- **Return path** `safeReturnPath(raw: unknown): string`: decode once (failure → `/`), must start with a single `/`,
  reject `//`, any `\`, control characters, `/login`; resolve with `new URL(raw, "http://x")` and require host `x`;
  return `pathname + search`; anything else `/`.

### 4. Storage impact
`users` ~0.25 KB per user; `sessions` ~0.15 KB each (TTL-cleaned, a handful live); `login_attempts` ~0.1 KB each
(TTL-cleaned after 15 min). Indexes a few KB. Total well under 100 KB. No binaries; audio stays on disk / openbible.com.
Ops: +2 `_id` reads per authenticated page render (deduped), action, or audio range request; negligible vs ~100 ops/s.

### 5. Task list
| # | Owner | Task | Depends on | Done when |
|---|-------|------|-----------|-----------|
| T1 | qa-engineer | Write failing tests from AC1-AC16 per the test map below, including `tests/helpers/auth.ts` (mock of `next/headers` `cookies()`/`headers()` with an in-memory cookie store; `signInAs(role)` creating a user + session in the memory DB and returning the cookie), the AC5 manifest test, proxy unit tests, e2e specs and the e2e seeding contract (T5). Update existing tests that stub `SONGS_ADD_FROM_BROWSER` to sign in as admin instead, and flip the repo-hygiene AC10 test to "`.env.example` does not name `SONGS_ADD_FROM_BROWSER`". | Gate 2 | All new tests RED for the right reason; existing unrelated tests still green; Test map filled. |
| T2 | backend-dev | Schemas, repositories, indexes + validator, `password.ts`, `session-token.ts`, `session.ts`, `login.ts`, rate limit, `return-path.ts`. | T1 | Unit + integration tests for AC1, AC9-AC15 (server parts) GREEN. |
| T3 | backend-dev | Guard every action and `GET /api/audio/[file]`; `getSongsAddAccess` + `browser.ts`; `loginAction`/`logoutAction`; `src/proxy.ts`; remove the flag code path. | T2 | AC5 manifest test, AC6/AC7/AC8/AC16 integration tests GREEN. |
| T4 | backend-dev | `scripts/auth/create-admin.ts` + `package.json` script. ∥ parallel with T3. | T2 | AC2, AC12 script tests GREEN (script logic in a testable function; prompt adapter thin). |
| T5 | backend-dev | E2E seeding: `tests/e2e/server.ts` creates `admin@e2e.test` (admin) and `user@e2e.test` (user) through the users repository with a fixed 20-char test password from `tests/e2e/constants.ts`; drops `SONGS_ADD_FROM_BROWSER`. ∥ parallel with T3/T4. | T2 | E2E server starts; users exist. |
| T6 | frontend-dev | Route group move to `src/app/(app)/`, slim root layout, `/login` page + `LoginForm` (labelled fields, `useActionState` pending state, `autocomplete="username"/"current-password"`, mobile + keyboard), page guards, sidebar `viewer` (admin link, "Cerrar sesión" form), Spanish copy in `es.ts`. | T3 | AC3, AC4, AC7 component + e2e tests GREEN; existing e2e GREEN when signed in. |
| T7 | qa-engineer | Playwright: setup project `auth.setup.ts` signs in through the UI as admin and as user and saves `tests/e2e/.auth/{admin,user}.json`; default project uses admin state; auth specs use an empty state. Full suite run. | T5, T6 | `pnpm typecheck`, `lint`, `test`, `e2e` pass. |
| T8 | backend-dev | Docs in the same PR: `docs/architecture.md` (auth section, proxy, collections, remove ADR-0013 flag text, "Auth v1" line), README/run notes for `auth:create-admin`. | T3, T6 | Docs match code. |
| T9 | owner | `.env.example`: confirm `SONGS_ADD_FROM_BROWSER` is absent (agents cannot read/write `.env*`); no new variable is needed. Run `pnpm db:indexes` and `pnpm auth:create-admin` against Atlas after merge. | — | Repo-hygiene test green; owner can sign in. |

### 6. Test strategy (AC → level → location)
| AC | Level | Location / what it proves |
|----|-------|---------------------------|
| AC1 | integration | `tests/integration/auth-users.test.ts`: unique email any case (index + collation), raw insert with role `owner` rejected by the validator, `UserDoc` parse. |
| AC2 | integration | `tests/integration/auth-create-admin.test.ts`: creates admin who can log in; rerun → `unchanged`, hash and role identical; `--update` changes both and revokes sessions. Static: no file under `src/app` imports `createUser` (grep test). |
| AC3 | component + e2e | `tests/component/login-form.test.tsx` (labels, pending state, keyboard submit); `tests/e2e/auth.spec.ts` (sign in → home, "Cerrar sesión" visible, mobile viewport). |
| AC4 | unit + e2e | `tests/unit/proxy.test.ts` (redirect with `next`, `/login` open, matcher via `unstable_doesMiddlewareMatch`); `tests/e2e/auth.spec.ts`: every page URL from a list built by globbing `src/app/(app)/**/page.tsx` with fixture params → lands on `/login`, body has no fixture verse, translation, lyric or title. |
| AC5 | integration | `tests/integration/auth-coverage.test.ts`: discovers every `src/app/**/route.ts` export and every export of files whose first statement is `"use server"`; the set must equal a manifest in the test (a new handler/action fails until it is added with a call recipe). Each is called with no cookie, an unknown token, an expired session and a revoked one → 401 / `{ ok:false, code:"unauthenticated" }`, no redirect; collection counts unchanged and the injected `fetch` never called. `loginAction` is listed as public (own tests); songs handlers prove 401 without the token. |
| AC6 | integration + e2e | `tests/integration/audio.test.ts`: with session, range request → 206 same bytes as before; without → 401. Existing `tests/e2e/audio.spec.ts` seeking/highlight green with admin state; one request without cookies → 401. |
| AC7 | integration + component + e2e | `songs-browser.test.ts`: user role → `forbidden` before parsing, no write, no fetch; admin → S-038 behavior. `songs-add-pages.test.tsx`: user sees "no disponible". `sidebar.test.tsx`: link only for admin. `songs-add.spec.ts` runs as admin. |
| AC8 | integration + unit | `songs-browser.test.ts`: flag `yes` with user role / no session still refused; admin works with flag absent. `repo-hygiene.test.ts`: no `SONGS_ADD_FROM_BROWSER` in `.env.example`, `src/`, `tests/e2e/server.ts`. |
| AC9 | unit + integration | `tests/unit/return-path.test.ts` table (`/songs/new` kept; `https://evil.com`, `//evil.com`, `/\evil.com`, `%2F%2Fevil.com`, `/%5Cevil.com`, `javascript:`, `/login` → `/`); `loginAction` redirect target asserted. |
| AC10 | integration | `tests/integration/auth-login.test.ts`: wrong password vs unknown email → identical result object; `verifyPassword` spy called once in both cases. |
| AC11 | integration | same file, fake timers: 5 failures → 6th (correct password) `rateLimited`; after 15 min success; per-address 20; counter persists after `closeDb()` + reconnect (restart). |
| AC12 | unit + integration | `tests/unit/password.test.ts` (salted, different hashes per call, format, parameters); integration: stored doc, captured `console.*` and action results never contain the password; script refuses 14 chars. |
| AC13 | integration | `auth-login.test.ts`: cookie options `httpOnly`, `sameSite: "lax"`, `path: "/"`, `expires` = +30 d, `secure` true with `x-forwarded-proto: https`; value 43 chars, DB stores only its sha256; editing the cookie → refused. |
| AC14 | integration + e2e | `logoutAction` deletes the session; replay of old cookie refused by page helper, handler and action (AC5 recipes); e2e: logout then back → `/login`. Static check: logout is a form action, no GET route. |
| AC15 | integration | demote admin in DB → next `getSongsAddAccess()` = `forbidden`; delete user → `resolveSession` null and session deleted. |
| AC16 | integration | `learning.test.ts`: signed in as admin and as user, grade/mine write `userId: "owner"`; existing suites unchanged. |

### 7. Risks & mitigations
- **A new action or route ships unguarded.** AC5 manifest test fails on any unlisted export; proxy is a second layer.
- **Late redirect leaks content in a stream.** Guards run before data reads; menu loaders check the session; proxy
  normally redirects before rendering; AC4 e2e asserts response bodies.
- **Stale role through caching.** Session reads never in `use cache*`; AC15 test.
- **Route-group move breaks imports/tests.** Mechanical move in one task (T6) with typecheck; test imports updated in T1.
- **scrypt memory (128 MiB) on a small future host / slow tests.** Parameters injectable in unit tests; e2e uses real ones;
  revisit in the hosting story.
- **Owner lockout by someone spamming the email.** 15-minute window; `pnpm auth:create-admin --update` does not need
  the login; acceptable while private.
- **Spoofable `x-forwarded-for` / `x-forwarded-proto` without a trusted proxy.** Email limit is independent; hosting story
  pins trusted proxy headers and HTTPS.
- **Audio cached by the browser after logout** (`Cache-Control: private, max-age=3600`): only on the owner's device; accepted.
- **Own security code.** `security-review` skill at `/review-story` (story already recommends it).

### 8. Needs licensing review?
**No.** No new content source, provider, lyrics, audio or API is added; content access only becomes stricter.
No new dependency (ADR-0014 uses `node:crypto`). S-024 C4 and the S-035 Gemini acceptance stay private-only.

### Decisions for the owner at Gate 2
1. Accept ADR-0014 (own implementation, no dependency) and mark ADR-0013 `Superseded by ADR-0014`.
2. Session lifetime 30 days absolute (alternative: 7 days, or sliding).
3. Rate limit 5 per email / 20 per address per 15 minutes, stored in MongoDB.
4. Minimum password 15 characters. **Changed by the owner on 2026-12-28: 8 characters**, enough while the app is private. Where this file says 15, read 8. Review it before a public release.
5. Songs API stays bearer-only (sessions not accepted on those three handlers).

## Licensing
(licensing-guardian)

## Test map
Status legend: RED = fails today for the missing behavior or module (T1, 2026-12-22); PIN = already green today, pins behavior that must not regress; E2E = written, not run in T1 (needs the build + T5/T6).

| AC | Test (file :: describe / test) | Status |
|----|-------------------------------|--------|
| AC1 | `tests/integration/auth-users.test.ts` :: "S-018 AC1 users collection" (case-insensitive unique index, validator refuses role `owner`/`ADMIN`/null, required fields, idempotent `ensureIndexes`); "the Zod schemas" (Role, Email, UserDoc) | GREEN (T2) |
| AC2 | `tests/integration/auth-create-admin.test.ts` :: "creates one admin ...", "the created admin can sign in", "running it again ... unchanged", "an existing user is NOT promoted", "--update sets the new password AND role admin, deletes sessions", "no src/app file can create a user" (runs the real CLI with `--password-stdin`) | GREEN (T4) |
| AC3 | `tests/integration/auth-login.test.ts` :: "S-018 AC3 successful sign-in"; `tests/component/login-form.test.tsx` :: "AC3 ..." (labels, autocomplete, keyboard, pending state, Spanish); `tests/e2e/auth.spec.ts` :: "AC3 signs in ...", "AC3 works with the keyboard only", "AC3 on a phone"; `tests/component/sidebar.test.tsx` :: "AC3 AC14 ... 'Cerrar sesión'" | GREEN server part (T2/T3); component GREEN (T6); e2e GREEN (T7) |
| AC4 | `tests/unit/proxy.test.ts` :: "AC4 proxy: pages without a cookie go to login", "AC4 proxy matcher"; `tests/integration/auth-session.test.ts` :: "AC4 requirePageUser ...", "AC4 no token ... WITHOUT touching the database"; `tests/unit/repo-hygiene.test.ts` :: "S-018 AC4 AC5 structure that keeps the app locked"; `tests/e2e/auth.spec.ts` :: "AC4 <every page> goes to the login screen and leaks no learner content", "AC4 the login screen is reachable ..." | GREEN session + proxy tests; repo-hygiene structure GREEN except the page-dir count (see frontend-dev handoff); e2e GREEN (T7) |
| AC5 | `tests/integration/auth-coverage.test.ts` :: "every handler and action is in the manifest" (discovery), "refused without a valid session" x 5 credential states x 9 recipes, "the songs API keeps the bearer token only", "the public actions"; `tests/unit/proxy.test.ts` :: "AC5 proxy: API paths"; `tests/integration/auth-session.test.ts` :: "AC5 requireActionUser / requireRequestUser"; `tests/e2e/auth.spec.ts` :: "AC5 AC6 the audio URL and the songs API answer 401" | GREEN in substance (verified against a scratch copy of the manifest test with the pre-move paths: 60/60); the real file GREEN after the T6 move |
| AC6 | `tests/integration/audio.test.ts` :: "S-018 AC6 chapter audio needs a session" (200 / 206 with a session, 401 without, no redirect to openbible.com); existing S-003/S-024 audio tests now send the session cookie; `tests/e2e/auth.spec.ts` :: "AC6 the audio route plays and seeks with the session cookie" | GREEN, except one S-024 test that builds its own cookie-less Request (see handoff); e2e GREEN (T7) |
| AC7 | `tests/integration/songs-browser.test.ts` :: "S-018 AC7 only admins add songs" (user -> `forbidden`, nobody -> `unauthenticated`, before input, no write, no fetch); `tests/integration/auth-session.test.ts` :: "AC7 a promoted user ..."; `tests/component/songs-add-pages.test.tsx` :: "S-018 AC7 the pages follow the role"; `tests/component/sidebar.test.tsx` :: "S-018 sidebar by role"; `tests/e2e/auth.spec.ts` :: "S-018 AC7 only admins add songs"; `tests/e2e/songs-add.spec.ts` runs as admin | GREEN server part (T3) + pages + sidebar (T6); e2e GREEN (T7) |
| AC8 | `tests/integration/songs-browser.test.ts` :: "S-018 AC8 the env flag has no effect any more"; `tests/unit/songs-add-gate.test.ts` (gate has no flag; ADR-0013 superseded PIN); `tests/component/songs-add-pages.test.tsx` :: "AC8 the SONGS_ADD_FROM_BROWSER variable has no effect"; `tests/unit/repo-hygiene.test.ts` :: "S-018 AC8 the env flag is gone" (needs owner T9 for `.env.example`) | GREEN gate + docs; hygiene still needs T9 (`.env.example`) and T6 |
| AC9 | `tests/unit/return-path.test.ts` (table); `tests/integration/auth-login.test.ts` :: "S-018 AC9 safe return path after login"; `tests/e2e/auth.spec.ts` :: "AC9 the return path" | GREEN server part (T2/T3); e2e GREEN (T7) |
| AC10 | `tests/integration/auth-login.test.ts` :: "S-018 AC10 generic login error" (identical result, hash check runs once in both cases); `tests/unit/password.test.ts` :: "AC10 exports a dummy hash"; `tests/component/login-form.test.tsx` :: "AC10 ..."; `tests/e2e/auth.spec.ts` :: "AC10 a wrong password and an unknown email show the same message" | GREEN server part + component (T6); e2e GREEN (T7) |
| AC11 | `tests/integration/auth-login.test.ts` :: "S-018 AC11 login rate limiting" (5 per email, 20 per address, window from first failure, success clears email only, survives `closeDb()`, stored hashed); `tests/component/login-form.test.tsx` :: "AC11 too many attempts ..." | GREEN server part (T2) + component (T6) |
| AC12 | `tests/unit/password.test.ts` (scrypt format, salt, verify); `tests/integration/auth-create-admin.test.ts` :: "S-018 AC12 ..." (14/129 chars refused, 15/128 accepted, never echoed); `tests/integration/auth-login.test.ts` :: "AC12 no plain-text password anywhere"; `tests/integration/auth-users.test.ts` :: "AC12 Password is 15 to 128" | GREEN (T2, T4) |
| AC13 | `tests/integration/auth-login.test.ts` :: "S-018 AC13 session cookie is hardened" (flags, 30-day expiry, `secure` via x-forwarded-proto, 43-char opaque value, only sha256 stored, edited cookie refused); `tests/e2e/auth.spec.ts` :: "AC13 the cookie is httpOnly, SameSite=Lax ..." | GREEN server part; e2e GREEN (T7) |
| AC14 | `tests/integration/auth-session.test.ts` :: "S-018 AC14 logout invalidates the session" (session deleted, cookie cleared, replay refused by page/handler/action helpers, logout is a form action not a GET route); `tests/e2e/auth.spec.ts` :: "AC14 'Cerrar sesión' ends the session ..." | GREEN server part (T3); e2e GREEN (T7) |
| AC15 | `tests/integration/auth-session.test.ts` :: "AC15 the add-songs access follows the stored role", "resolveSession" (demoted admin, deleted user); `tests/integration/songs-browser.test.ts` :: "AC15 a demoted admin loses the add flow"; `tests/integration/audio.test.ts` :: "a session whose user was deleted is 401" | GREEN, except the `audio` deleted-user case (not re-run, see handoff) |
| AC16 | `tests/integration/learning.test.ts` :: "S-018 AC16 learning data is unchanged by login" (mine and grade as admin and user write `userId: "owner"`, one shared deck); the whole existing learning, review and songs suites stay as the regression net | GREEN (T6) |

**QA run 2026-12-22 (final):** all rows above are now PASS (vitest 1078 passed; Playwright 57 passed, 1 skipped = the `.live` audio spec), except AC8's `.env.example` hygiene test, which is OWNER-PENDING (T9: delete `SONGS_ADD_FROM_BROWSER=yes`). Every AC1-AC16 has at least one passing test.

Existing tests changed by this story: `tests/unit/songs-add-gate.test.ts` (S-038 AC10 `isSongsAddEnabled` tests replaced by the role gate, S-018 AC8), `tests/unit/repo-hygiene.test.ts` (S-038 AC10 "`.env.example` names `SONGS_ADD_FROM_BROWSER`" flipped to "does not name it"), `tests/integration/songs-browser.test.ts` (flag stub replaced by signing in as admin; S-038 AC10 block replaced by S-018 AC7/AC8; imports moved to `@/app/(app)/...`), `tests/component/songs-add-pages.test.tsx` (flag stubs replaced by a `getSongsAddAccess` stand-in; imports moved), `tests/component/sidebar.test.tsx` (`viewer` prop, default admin), `tests/integration/audio.test.ts` (requests carry a session cookie), `tests/integration/learning.test.ts` (new AC16 block only), `tests/e2e/server.ts` (no flag; seeds `admin@e2e.test` and `user@e2e.test`), `tests/e2e/constants.ts`, `tests/e2e/songs-add.spec.ts` (comment only).

## Owner decisions (Gate 1, 2026-12-22)

- Story approved as written, with the product-owner's assumptions: the `SONGS_API_TOKEN` bearer path stays next to sessions; deploy/hosting is a separate story; rate-limit scope, session lifetime and minimum password length are decided at plan time; registration mode (admin invite vs open) is decided in the next story.

## Owner decisions (Gate 2, 2026-12-22)

- Plan approved as written. ADR-0014 accepted; ADR-0013 superseded by ADR-0014.
- Sessions: 30 days, fixed (not sliding). Login rate limit: 5 failures per email or 20 per client address within 15 minutes. Password length 15 to 128 characters. The songs API (`/api/songs/**`) stays bearer-token only; sessions are not accepted there.

## Handoffs
### qa-engineer — 2026-12-22
- Changed (T1, tests only, nothing committed): new `tests/helpers/auth.ts`, `tests/unit/{return-path,password,proxy}.test.ts`, `tests/integration/auth-{users,login,session,coverage,create-admin}.test.ts`, `tests/component/login-form.test.tsx`, `tests/e2e/{auth.setup.ts,auth.spec.ts,.auth/.gitignore}`; updated the existing tests listed under `## Test map`.
- How to verify: `"$LOCALAPPDATA/nvm/v24.24.0/node.exe" node_modules/vitest/vitest.mjs run` (Node 24). Baseline at T1: 757 passed, 183 failed, 40 skipped (the `auth-login` file is blocked by its missing import), 3 files failed to load (`login-form`, `songs-add-pages`, `songs-browser`: module not found). Every failure is a missing module or missing behavior; the previously green suites outside the files changed here are untouched. Playwright was not run.
- Contract the tests assume (backend-dev / frontend-dev: shapes the Plan names but not fully specifies):
  - `@/server/auth/password`: `hashPassword(plain): Promise<string>`, `verifyPassword(plain, hash): Promise<boolean>` (false, never throws, on a malformed hash), `DUMMY_HASH`. `loginAction` must call `verifyPassword` exactly once per attempt through that module (the test spies on it).
  - `@/server/auth/session`: `resolveSession(token, now)`, `getCurrentUser`, `requirePageUser` (redirect `/login`), `requireActionUser(role?)`, `requireRequestUser(request)` (401 `{ error: "unauthorized" }`). `@/server/auth/songs-add-gate`: `getSongsAddAccess()`, `isSongsAddEnabled` removed.
  - `@/app/login/actions`: `loginAction(prev, formData)` reads `email`, `password`, `next`; failure results `{ ok: false, code: "invalidCredentials" | "rateLimited" | "invalidInput" | "serverError" }`; success redirects (no result). `logoutAction()` redirects to `/login`. `@/app/login/LoginForm` exports `LoginForm({ next? })` (labels /correo/ and /contraseña/, a submit button named entrar, iniciar sesión or ingresar, `role="alert"` message).
  - Cookie `bm_session`, set through `cookies().set` with `{ httpOnly, sameSite: "lax", path: "/", expires, secure }`; session `_id` = sha256(token); login attempts `_id` = `email:<sha256 of the lower-cased email>` / `ip:<sha256 of the first x-forwarded-for value>` with `{ count, resetAt }`; collections `users`, `sessions`, `login_attempts`.
  - `src/proxy.ts` exports `proxy` and `config`. Sidebar/MobileMenu take `viewer: { id, email, role }`; the add-song link and "Cerrar sesión" (a `<form>` submit button bound to `logoutAction`) depend on it.
  - CLI `scripts/auth/create-admin.ts`: `--email`, `--password-stdin`, `--update`; prints `created` | `unchanged` | `updated` plus the email; exit non-zero on a bad password or email. The tests run it for real with `tsx --conditions=react-server`.
  - `tests/e2e/server.ts` seeds users with raw inserts using `hashPassword` (the users repository signature is not specified in the Plan).
- Open issues / plan gaps:
  - `playwright.config.ts` and `.gitignore` are outside the T1 edit surface. T7 must add the `setup` project (`testMatch: /auth\.setup\.ts/`) and make the `chromium` project depend on it with `storageState: "tests/e2e/.auth/admin.json"` (`ADMIN_STATE` in `tests/e2e/constants.ts`). `.gitignore` for `/tests/e2e/.auth/` is covered by `tests/e2e/.auth/.gitignore`.
  - `.env.example` still has the line `SONGS_ADD_FROM_BROWSER=yes` (seen through the hygiene test output; agents may not read `.env*`). The AC8 hygiene test stays red until the owner removes it (T9). A committed example holding `yes` is worth a look.
  - Plan note: `(app)/layout.tsx` must call `getCurrentUser()` (hygiene test asserts it) and every `(app)` page directory must reference `requirePageUser(` in a `.tsx` next to `page.tsx` (hygiene test asserts it).
  - Test files that import moved paths (`@/app/(app)/...`) fail to load until T6 moves the routes, so the S-038 browser suite (`songs-browser`, `songs-add-pages`) is red as a whole until then. Intentional.
  - AC11 e2e is not written (a lockout would break the shared e2e database); covered at integration level.

### backend-dev — 2026-12-22
- Changed (T2-T5, nothing committed): new `src/schemas/auth.ts`, `src/lib/return-path.ts`, `src/proxy.ts`, `src/server/auth/{password,session-token,session,login,create-admin}.ts`, `src/server/repositories/{users,sessions,login-attempts}.ts`, `src/app/login/actions.ts` (`loginAction`, `logoutAction`), `scripts/auth/create-admin.ts`. Changed: `src/server/auth/songs-add-gate.ts` (`getSongsAddAccess`, flag removed), `src/server/services/songs/browser.ts`, `src/server/db/{collections,indexes}.ts` (3 accessors; `users` validator via createCollection/collMod; indexes: users email unique collation en/2, sessions TTL expiresAt + userId, login_attempts TTL resetAt), the three guarded actions (`review`, `read/...`, `songs/[id]`), `src/app/api/audio/[file]/route.ts`, result types in `src/schemas/{learning,content,songs}.ts`, `package.json` (`auth:create-admin`), `docs/architecture.md` (Auth section, flag text removed), comment in `services/user.ts`. `addSongAction`, `retrySongAction`, `retryTranslationAction` needed no edit: they go through `browser.ts`, which now checks the role first.
- Storage: users ~0.25 KB each, sessions ~0.15 KB, login_attempts ~0.1 KB (TTL), well under 100 KB. Run `pnpm db:indexes` once on Atlas (it also applies the `users` validator), then `pnpm auth:create-admin`.
- T5: `tests/e2e/server.ts` and `constants.ts` already seeded both users with the real hash (qa-engineer, T1); no edit needed. Playwright not run.
- Green: unit `return-path`, `password`, `proxy`, `songs-add-gate`; integration `auth-users`, `auth-login`, `auth-session`, `auth-create-admin` (all 148 + create-admin). `auth-coverage`: 39 pass; 34 fail only because they import `@/app/(app)/...` (T6). A scratch copy of that file with the pre-move paths passed 60/60 (scratch file deleted).
- Still red, waiting on T6: `auth-coverage` (34), `learning` AC16 (4, import `@/app/(app)/...`), `songs-browser`, `songs-add-pages`, `login-form`, `sidebar` (viewer), `repo-hygiene` (4 structure tests need the route group; 2 AC8 tests need T9 and the doc/e2e cleanup, the doc part is done).
- Needs frontend-dev (T6), these break `tsc` today: `src/app/songs/new/NewSongContent.tsx` and `src/app/songs/new/[id]/SongProgressContent.tsx` still import the removed `isSongsAddEnabled` (use `getSongsAddAccess()`: `admin` shows the form, otherwise `SongsAddUnavailable`); `es.errors` needs an `unauthenticated` message (Reader, ReviewSession, SongPlayer index it with the new result code); `AddSongForm` still reads the retired code `"disabled"`: show the unavailable text for `"unauthenticated"` / `"forbidden"` and drop `"disabled"` from `AddSongFormState` in `src/schemas/songs.ts` (kept there only so the old form compiles). The action files still live in the old paths: T6 moves them with the pages (the guards are already inside).
- Plan gaps / issues: (1) `tests/integration/audio.test.ts` "S-024 remote fallback > AC4 always points at the declared provider" builds its own `Request` without the session cookie, so it gets 401 now; qa-engineer should add the cookie (not weakened by me). (2) `x-forwarded-for` / `x-forwarded-proto` are trusted as the plan says; the hosting story must pin them. (3) `logoutAction` clears the cookie even if the session delete fails (logged by error name only).
- Commands (Node 24): `vitest run` full: 930 passed, 50 failed (all listed above, plus the audio one); `tsc --noEmit`: errors only in the T6 files above and tests that import moved paths; eslint on changed files: 0 errors.

### frontend-dev — 2026-12-22
- Changed (T6, nothing committed). Moved with `git mv` into `src/app/(app)/`: `page.tsx`, `loading.tsx`, `bible/`, `read/`, `review/`, `songs/` (URLs unchanged, `actions.ts` guards untouched). Stay outside: `api/`, `login/`, `error.tsx`, `not-found.tsx`, `globals.css`, `layout.tsx`.
- `src/app/layout.tsx` is now only `<html>/<body>`, fonts and metadata (no menu data, no skip link). New `src/app/(app)/layout.tsx`: skip link, mobile header, sidebar and `<main id="contenido">`; it calls `getCurrentUser()` once and the book/song menu loaders wait for it and return `null` without a session. A small async `Menu` waits only for the session lookup (not the books) to pass `viewer` to `SidebarNav`/`MobileMenu`.
- New `src/app/login/page.tsx` (Suspense around `searchParams`, reads `next`) and `LoginForm.tsx` (`LoginForm({ next? })`, `useActionState`, labelled fields, hidden `next` only when given, email kept after a failure, password cleared, `role="alert"` generic message, button keeps its label and gets `disabled` + `aria-busy` while pending plus a `role="status"` "Entrando…"). The server re-validates `next` via `safeReturnPath` (AC9); the form does not.
- `Sidebar.tsx`: optional `viewer` prop; "Agregar canción" only when `viewer.role === "admin"`; "Cerrar sesión" is a `<form action={logoutAction}>` submit button with the viewer's email above it (also inside the mobile menu). Without `viewer` (tests rendering it bare) neither appears.
- Page guards: `await requirePageUser()` right after `connection()` in the home, review, bible, read and song pages, and in `NewSongContent` / `SongProgressContent`, which then use `getSongsAddAccess() === "admin"` for the form, else `SongsAddUnavailable` (the progress page does not read the song for non-admins).
- Fixed the tsc breaks: `es.errors.unauthenticated`; `AddSongForm` shows the unavailable text for `unauthenticated`/`forbidden`; `"disabled"` removed from `AddSongFormState`. New copy in `es.ts`: `login.*`, `nav.logout`.
- Verify (Node 24): `vitest run`: 1074 passed, 4 failed (below); `tsc --noEmit`: only 2 test-file errors (below); eslint `src`: clean. Playwright not run.
- Still red, not frontend work: (1) `tests/unit/repo-hygiene.test.ts` AC4 "every learner page checks the session": expects at least 8 page dirs but the app has 7 (home, bible, read, review, songs/[id], songs/new, songs/new/[id]); every one of the 7 does call `requirePageUser(`. qa-engineer should lower it to 7. (2) same file AC8: `.env.example` still has `SONGS_ADD_FROM_BROWSER=yes` (owner, T9). (3) `tests/component/add-song-form.test.tsx` "AC10 a 'disabled' answer ...": uses the retired code `"disabled"` (also a tsc error); qa-engineer should change it to `unauthenticated`/`forbidden`. (4) `tests/integration/audio.test.ts` S-024 AC4 builds a cookie-less `Request` (already reported by backend-dev). Also a tsc error in `tests/integration/auth-create-admin.test.ts:164` (regex flag vs tsconfig target es2018).
- Not done / for T7: Playwright (`playwright.config.ts` setup project); the stale `.next/types` still points to the old page paths until the next `next dev`/`build` regenerates them (gitignored, not source).

### qa-engineer (T7) — 2026-12-22
- Changed (tests/config only, nothing committed): `playwright.config.ts` (`setup` project with `testMatch: /auth\.setup\.ts/`; `chromium` depends on it, ignores the setup file and uses `storageState: tests/e2e/.auth/admin.json`); `tests/unit/repo-hygiene.test.ts` AC4 now asserts the explicit list of 7 page dirs (`""`, `bible/[version]/[book]`, `read/[version]/[chapter]`, `review`, `songs/[id]`, `songs/new`, `songs/new/[id]`); `tests/integration/audio.test.ts` S-024 AC4 sends the session cookie; `tests/integration/auth-create-admin.test.ts` regex without the `s` flag (same assertion: `[^)]` already spans newlines); `tests/e2e/auth.spec.ts` AC10 locator excludes Next's `#__next-route-announcer__` (it is also `role="alert"`, strict-mode violation; test defect, not product).
- `add-song-form` "disabled" test was already fixed by the time I ran it.
- Results (Node 24): `tsc --noEmit` clean (after deleting only gitignored `.next/types` and `.next/dev/types`, then `next typegen`); eslint 0 errors, 6 pre-existing warnings; vitest 1078 passed, 1 failed (54 files); `next build` OK; Playwright 57 passed, 1 skipped (the `.live` audio spec), 0 failed.
- Remaining failure: `tests/unit/repo-hygiene.test.ts` "AC8 .env.example no longer names SONGS_ADD_FROM_BROWSER" (owner T9: delete `SONGS_ADD_FROM_BROWSER=yes`).
- Note: the e2e web server log prints a Next "blocking-prerender-current-time" (`new Date`) message during requests; tests pass, not investigated (product code).

## Review
(code-reviewer, 2026-12-22, diff `728d642...HEAD`, 6 commits)

**Verdict: CHANGES_REQUESTED** (one major finding; the rest are minor/nit).

Checked and fine: scrypt N=2^17/r=8/p=1, 16-byte salt, 64-byte key, `timingSafeEqual`, bounded params from stored hashes, `verifyPassword` never throws; unknown email runs one scrypt against `DUMMY_HASH` with the same params and both failure paths do the same writes (AC10); token = 32 random bytes, only sha256 stored, TTL index, absolute 30 days, cookie `httpOnly`/`lax`/`path=/`/`expires` (AC13); logout deletes the row and the cookie through a form action (AC14; CSRF covered by Next's built-in Origin/Host check on Server Actions); `resolveSession` re-reads session and user on every call, no `use cache`, deleted user -> session deleted (AC15); every page (`requirePageUser` after `connection()`, before data), every action (`requireActionUser` or `getSongsAddAccess` as first statement) and `GET /api/audio/[file]` (first line) are guarded (AC5/AC6), and the AC5 manifest test pins it; `/api/songs/**` handlers untouched (bearer only); root layout and login page load no learner data, menu loaders wait for the session (AC4); `safeReturnPath` rejects every AC9 variant I tried (`//`, `/\`, `%2F%2F`, `/%2F%2F`, `%252F` double encoding, `/.//host`, tabs/newlines, `javascript:`); `src/proxy.ts` matches this Next.js version (named `proxy` export, no `runtime`, Server Functions still checked inside, per `node_modules/next/dist/docs/app/api-reference/file-conventions/proxy.md`); logs carry no email/password (only error names); indexes cover every new filter (`users.email` collated unique, `sessions._id`/`userId`/TTL, `login_attempts._id`/TTL); storage impact noted (< 100 KB); no new dependency; ADR-0013 superseded, ADR-0014 present, architecture.md has an Auth section. Ran (Node 24) the 9 auth-related Vitest files: 260 passed, 1 failed (the known owner-pending `.env.example` AC8 hygiene test, T9).

1. **major** — `src/server/auth/login.ts:38-51` with `src/server/repositories/login-attempts.ts:7-12`: the rate limit is check-then-act. `activeFailures` reads the counters, then the attempt waits for scrypt (queued in the 4-thread libuv pool, ~100+ ms each), and only then `recordFailure` increments. N concurrent POSTs all read `count < 5` before any increment lands, so a scripted burst gets N password guesses per window for one email, and a correct password inside the burst signs in even after 5 failures. AC11 ("further attempts are refused ... even with the correct password") is not met under concurrency, and the Plan's "atomic upsert" only covers the increment, not the decision. **Fix:** reserve before hashing: for both keys run the same pipeline upsert as `findOneAndUpdate(..., { upsert: true, returnDocument: "after" })` and refuse with `rateLimited` when the returned count is above the limit (email > 5, address > 20); only then call `verifyPassword`; on success `clearFailures(emailKey)` as today. Add an integration test that fires e.g. 10 wrong attempts with `Promise.all` for one email and asserts `verifyPassword` ran at most 5 times and a following correct attempt is `rateLimited`.
2. **minor** — `src/app/login/actions.ts:31`: the address key is the FIRST `x-forwarded-for` value, which the client controls even behind a proxy (proxies append on the right). Besides rotating it to skip the 20/address limit (accepted in the Plan), anyone can send `x-forwarded-for: <owner address>` (`::1`/`127.0.0.1` locally, or the owner's IP) 20 times and lock the owner's address out for 15 min without knowing the email. Accepted risk while private/localhost; **fix in the hosting story:** take the rightmost hop added by the trusted proxy (or the socket address) and record that in ADR-0014's follow-up.
3. **minor** — `src/server/auth/password.ts:11,31` + `login.ts:47-48`: each unauthenticated login costs one 128 MiB scrypt run; rotating emails and `x-forwarded-for` avoids both limits, so an anonymous client can keep the pool and ~512 MiB busy. Listed in Plan risks for later; **fix in the hosting story:** a global concurrent-hash cap (e.g. a small semaphore that answers `rateLimited` when full) or a platform rate limit.
4. **minor** — `src/server/db/indexes.ts:21-25`: `ensureUsersValidator` runs first in `ensureIndexes` and calls `collMod` whenever `users` exists. `collMod` is not in MongoDB's `readWrite`/`readWriteAnyDatabase` roles (it is `dbAdmin`), so with a typical Atlas "read and write" user the first `pnpm db:indexes` works (createCollection) but every later run throws before any index is created. memory-server has no auth, so tests cannot see it. **Fix:** read `options.validator` from `listCollections` and skip `collMod` when it already equals `USERS_VALIDATOR`, and/or run the validator step after the indexes with a clear error message; or document that the db:indexes user needs `dbAdmin` on this database. Owner: confirm the Atlas user's role when running T9.
5. **nit** — `src/lib/return-path.ts:11` with `src/app/login/page.tsx:9`: `searchParams.next` is already decoded by Next, and `safeReturnPath` decodes again, so a legitimate path containing `%25`, `%3F` or `%26` returns to a different (still same-origin) URL. Safe as is (decoding before checking is conservative); optional fix: validate the decoded form but return the URL built from the raw value.
6. **nit** — `src/app/login/actions.ts:42`: signing in while a valid `bm_session` is already present overwrites the cookie but leaves the old session row valid for up to 30 days. **Fix:** before setting the new cookie, `deleteSession(hashToken(old))` when the old value matches `TOKEN_SHAPE`.
7. **nit** — `docs/architecture.md:44,53`: line 44 still says the audio handler is unauthenticated in effect (no mention of the session / `401`), and line 53 points at `src/app/songs/new/actions.ts` and `src/app/songs/new/[id]/actions.ts`, now under `src/app/(app)/`. **Fix:** add "needs a session (`401` without)" to the audio entry and update the two paths.
8. **nit** — `scripts/auth/create-admin.ts:54-57,67`: Ctrl-C rejects without `stdin.pause()`/`off("data")` (the process may hang until the DB closes), and `--password-stdin` on an interactive TTY echoes the password. **Fix:** clean up the listener on cancel; refuse `--password-stdin` when `process.stdin.isTTY`.

Owner-pending (not a code defect): delete `SONGS_ADD_FROM_BROWSER=yes` from `.env.example` (T9) so the AC8 hygiene test goes green.

### Review round 1 fixes (orchestrator, 2026-12-28)
- 1 (major): fixed. `reserveAttempt` checks and counts in one atomic write before scrypt; a refused attempt is not counted; an attempt refused by the address limit gives the email attempt back; a success clears the email counter and gives its address attempt back. Tests: parallel burst, correct password while five attempts are in flight, address-only refusal.
- 2, 3 (minor): deferred to the hosting story, as the review recommends (localhost only until then).
- 4 (minor): fixed. `collMod` runs only when the stored validator differs.
- 5 (nit): kept as is; decoding before checking is the conservative choice.
- 6, 7, 8 (nits): fixed (old session of the browser deleted on sign-in; architecture paths; cancel cleanup and no `--password-stdin` on a terminal).
- Still pending for the owner (T9): delete the `SONGS_ADD_FROM_BROWSER` line from `.env.example`; its hygiene test stays red until then.

### Review round 2 (code-reviewer, 2026-12-28, commit 5dc4c42)
**Verdict: APPROVE.** Two minors and three nits, handled after it: a database error before the password verdict gives the attempts back; the address is reserved before the email; a failed delete of the old session no longer fails a correct login. The Plan text on "check, verify, increment" is superseded by round 1. Not done: a test proving `collMod` is skipped. Must be closed before any public deploy: round-1 findings 2 and 3.

### code-reviewer on dd68bb4, 2026-12-28
APPROVE, no way found to bypass the rate limit. Nit fixed: the schema of a login attempt allows a count of 0.

## QA
(qa-engineer, 2026-12-22, Node 24, memory DB only, nothing pointed at Atlas)

**Verdict: PASS, with one owner-pending item (not a code defect).**

Suites run on the committed branch `story/S-018-login-admin-role`:
| Suite | Result |
|-------|--------|
| `tsc --noEmit` | clean, 0 errors |
| `eslint .` | 0 errors, 6 pre-existing warnings (unused vars in `.github/modernize/...` and `scripts/content/cli.ts`, not S-018) |
| `vitest run` | 1078 passed, 1 failed, 0 skipped (54 files: 53 passed, 1 failed) |
| `next build` + Playwright | 57 passed, 1 skipped, 0 failed |

- **Failed vitest test (owner-pending, AC8):** `tests/unit/repo-hygiene.test.ts` > "S-018 AC8 the env flag is gone" > "AC8 .env.example no longer names SONGS_ADD_FROM_BROWSER": `.env.example` still contains `SONGS_ADD_FROM_BROWSER=yes`. Owner action (T9): delete that line (agents may not touch `.env*`). The code, docs and e2e setup no longer use the variable (the sibling test "no source, e2e setup or current doc mentions it" passes), and the integration test "the env flag has no effect" passes.
- **Skipped Playwright test:** `tests/e2e/audio-remote.live.spec.ts` (the S-024 live remote-audio check against openbible.com) via `test.skip(!process.env.E2E_LIVE, ...)`. Skipped by design unless `E2E_LIVE=1`; it needs the live network, so it is not part of the S-018 criteria.
- **Environment note:** the e2e web server needs `tsx` on PATH (`node_modules/.bin`) when run from this shell; without it the config's webServer fails to start (tooling, not a product issue). Run with Node 24 and `node_modules/.bin` on PATH.
- **Exploratory note (not blocking, product code):** during e2e the Next server logs `Route "/songs/[id]": ... unstable value new Date() while prerendering` (blocking-prerender-current-time). Tests pass and pages render; it is the message already noted by the T7 handoff. Suspected cause: a `new Date()` read in the song page before `connection()`/a Suspense boundary. Worth a follow-up, not an AC failure.
- **AC coverage:** every AC1-AC16 maps to at least one test in `## Test map` and all of those tests pass today; the only red test is the AC8 `.env.example` hygiene one above.
