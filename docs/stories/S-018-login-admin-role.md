---
id: S-018
title: Login and admin role (every page requires a session; only admins add songs)
type: feature        # feature | spike | chore | bug
status: in-progress         # draft | approved | planned | plan-approved | in-progress | in-review | done | blocked | dropped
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
4. Minimum password 15 characters.
5. Songs API stays bearer-only (sessions not accepted on those three handlers).

## Licensing
(licensing-guardian)

## Test map
| AC | Test | Status |
|----|------|--------|

## Owner decisions (Gate 1, 2026-12-22)

- Story approved as written, with the product-owner's assumptions: the `SONGS_API_TOKEN` bearer path stays next to sessions; deploy/hosting is a separate story; rate-limit scope, session lifetime and minimum password length are decided at plan time; registration mode (admin invite vs open) is decided in the next story.

## Owner decisions (Gate 2, 2026-12-22)

- Plan approved as written. ADR-0014 accepted; ADR-0013 superseded by ADR-0014.
- Sessions: 30 days, fixed (not sliding). Login rate limit: 5 failures per email or 20 per client address within 15 minutes. Password length 15 to 128 characters. The songs API (`/api/songs/**`) stays bearer-token only; sessions are not accepted there.

## Handoffs
### <agent> — YYYY-MM-DD
- Changed:
- How to verify:
- Open issues:

## Review
(code-reviewer)

## QA
(qa-engineer)
