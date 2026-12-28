# ADR-0014: Authentication and sessions: own email+password login with database sessions

- **Status:** Accepted (owner, Gate 2 of S-018, 2026-12-22)
- **Date:** 2026-12-22
- **Deciders:** Owner (human), proposed by `architect`
- **Related stories:** S-018 (supersedes ADR-0013; keeps ADR-0010's bearer token for the songs API)

## Context
- S-018 locks the whole app (pages, `/api/audio/[file]`, every Server Action) behind a session and adds a
  role (`admin` | `user`); only admins add songs. Only **email + password** is needed: no OAuth, no
  registration, no password reset, no 2FA in this slice. Users are created by a local script.
- Stack is fixed by ADR-0008: one Next.js app (16.5.3, App Router, `cacheComponents: true`,
  `partialPrefetching: true`) + MongoDB Atlas free cluster (512 MB, ~100 ops/s) + Zod. Node 24.
- Next.js 16 facts that shape the design (read 2026-12-22 in `node_modules/next/dist/docs/`):
  - `middleware.ts` is deprecated and renamed `proxy.ts`; with a `src/` folder it lives in `src/`;
    it runs on the Node.js runtime and must not export `runtime`
    (`app/api-reference/file-conventions/proxy.md`, `middleware.md`, `src-folder.md`).
  - Proxy is for **optimistic** checks only (cookie read, no database); it can silently miss Server
    Functions when a matcher or route moves, so every action and route handler must check itself
    (`proxy.md` "Execution order", `app/guides/authentication.md` "Optimistic checks with Proxy",
    `app/guides/data-security.md`).
  - Server Actions are reachable by direct POST; Next.js compares `Origin` with `Host` and only
    accepts POST (`data-security.md` "Allowed origins"). Cookies can be set or deleted only in
    Server Functions and Route Handlers (`app/api-reference/functions/cookies.md`).
  - With Cache Components a session read must sit behind `<Suspense>`; `use cache: private` keeps a
    session-derived result in the browser for a `stale` of about 5 minutes
    (`app/guides/authentication-with-cache-components.md`). React `cache()` only dedupes within one
    render pass and does nothing in actions and route handlers (`authentication.md` "Creating a DAL").
  - `unauthorized()` / `forbidden()` are experimental (`file-conventions/unauthorized.md`): not used.
- S-018 AC15 requires the **current stored role** to decide on the next request, so the role cannot
  live only in a signed cookie or in a browser cache.
- Solo developer, personal private app; fewer moving parts and no new secret to manage is a real win.

## Options considered
### Option A — Auth.js (NextAuth v5) with Credentials provider + MongoDB adapter
- Pros: well known; adapters exist for MongoDB.
- Cons: v5 never left beta and the project is in maintenance under the Better Auth team since
  2025-09-22 ("new projects should start on Better Auth";
  https://better-auth.com/blog/authjs-joins-better-auth, checked 2026-12-22). The Credentials provider
  is documented as JWT-session only, so database sessions and instant revocation (AC14, AC15) need
  workarounds. Needs `AUTH_SECRET`. Large surface (OAuth, callbacks) for a feature we do not use.
  Password hashing is still ours to write.

### Option B — Better Auth (email+password plugin, built-in MongoDB adapter)
- Pros: actively maintained; email+password built in with hashing, database sessions, rate limiting
  and a Next 16 `proxy.ts` guide (https://www.better-auth.com/docs/integrations/next, checked
  2026-12-22); admin/role plugin available for later stories (registration, per-user decks).
- Cons: a large new dependency plus a catch-all route handler `/api/auth/[...all]` that we must also
  cover in the AC5 enumeration; owns its own collection names and shapes (`user`, `session`,
  `account`, `verification`) that we would have to map to our camelCase/Zod rules; needs
  `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`; Server Actions need its `nextCookies()` plugin to set
  cookies; its docs do not mention Cache Components, and its optional cookie cache would delay role
  changes (AC15) unless turned off. Most of its value (OAuth, email flows, 2FA) is out of scope.

### Option C — Own minimal implementation (no new dependency)
- Password hash: `node:crypto.scrypt` (stable, built in), OWASP minimum parameters N=2^17, r=8, p=1,
  64-byte key, 16-byte random salt, stored as a self-describing string
  `scrypt$17$8$1$<salt b64>$<hash b64>` so parameters can be raised later. Comparison with
  `timingSafeEqual`. (OWASP Password Storage Cheat Sheet ranks Argon2id first and scrypt
  N=2^17/r=8/p=1 second: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html,
  values cross-checked 2026-12-22. Node's own `crypto.argon2` exists since v24.7.0 but is
  Stability 1 Experimental: https://nodejs.org/fr/blog/release/v24.7.0, checked 2026-12-22.)
- Session: 32 random bytes (`randomBytes`) as base64url in an `httpOnly`, `sameSite=lax`, `path=/`
  cookie, `secure` when the request is HTTPS, fixed `expires`. MongoDB stores only
  `sha256(token)` as the session `_id` (a database leak yields no usable cookie), with `userId`,
  `createdAt`, `expiresAt` and a TTL index on `expiresAt`. No signing secret needed: the token is
  opaque and only meaningful through the lookup.
- Every check reads the session and the user (two `_id` lookups) so the current role always decides.
- Pros: zero dependencies; full control of collection shapes (Zod, camelCase, indexes, validator);
  no secret env var; trivially testable with `mongodb-memory-server` (pure hashing/token functions,
  repositories, services); works with Cache Components because it is just `cookies()` + driver
  calls; logout and role changes take effect on the next request by construction.
- Cons: we own security-sensitive code (hashing parameters, timing, cookie flags, rate limiting); a
  security review at `/review-story` is required. Later features (password reset, OAuth, 2FA) must be
  built or trigger a migration to a library.

### Option D — Stateless signed/encrypted cookie (iron-session or `jose`)
- Pros: no database read per request; Next.js docs examples use it.
- Cons: a new dependency and a secret; logout cannot revoke a copied cookie and a role change waits
  for the cookie to expire unless a database check is added anyway (AC14, AC15), which removes the
  only advantage.

## Decision
We choose **Option C** because AC14 and AC15 (server-side logout, current role on every request)
need a database lookup per request anyway, and with that lookup in place a library adds a large
surface, a secret and foreign collection shapes for features this app does not use. scrypt in
`node:crypto` with OWASP parameters, an opaque random token stored hashed in a `sessions` collection
with a TTL index, a `proxy.ts` optimistic redirect and one authoritative server-side helper used by
every page, route handler and Server Action give the required behavior with no new dependency.
Sessions last **30 days, absolute (not sliding)**; login failures are limited in MongoDB per email
(5 per 15 minutes) and per client address (20 per 15 minutes); passwords need **8 to 128 characters**
(15 until 2026-12-28, when the owner lowered it for private use; review it before a public release).
The `SONGS_API_TOKEN` bearer path (ADR-0010) stays as the only credential of the three songs route
handlers; sessions are not accepted there. ADR-0013's env flag is removed: the `admin` role decides.

## Consequences
- Positive: no new package, no new secret; `users`, `sessions` and `login_attempts` follow our Zod and
  index rules; revocation and demotion are immediate; total storage is a few KB.
- Negative / risks: two extra indexed reads per authenticated request (pages, actions and each audio
  range request), well under the free-cluster ops limit for one user; scrypt with N=2^17 uses
  128 MiB and roughly 0.2-0.5 s per login (acceptable; also the brute-force cost). The email lockout
  can be abused to lock the owner out for 15 minutes at a time; acceptable while private.
  Session reads must never be wrapped in `use cache` / `use cache: private` (would break AC15).
  We maintain security code ourselves: covered by AC tests and `security-review` at `/review-story`.
- Follow-up work (stories): registration of `user` accounts (next story) reuses `createUser`; per-user
  decks replace `OWNER_ID`; deploy/hosting story sets HTTPS (cookie becomes `secure`), checks the
  proxy-forwarded headers used for the client address, and adds "no `SONGS_ADD_FROM_BROWSER`" to its
  checklist only as a historical note. Revisit argon2id when `node:crypto.argon2` is stable.

## Verification
- S-018 AC tests: AC5 enumeration of every route handler and Server Action refuses without a
  session; AC10 hash runs for unknown emails; AC11 lock survives a new process (MongoDB); AC13 cookie
  flags; AC14 replayed cookie refused; AC15 demotion effective on the next request.
- `pnpm db:stats` shows `users` + `sessions` + `login_attempts` under 100 KB.
- Revisit when a feature needs OAuth, password reset or 2FA, or when the app gets more than a handful
  of users.
