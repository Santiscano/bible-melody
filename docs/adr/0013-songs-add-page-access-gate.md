# ADR-0013: Adding songs from the browser: Server Actions behind a default-off server flag

- **Status:** Superseded by ADR-0014 (owner, Gate 2 of S-018, 2026-12-22). Previously accepted at
  Gate 2 of S-038, 2026-12-19.
- **Date:** 2026-12-19
- **Deciders:** Owner (human), proposed by `architect`
- **Related stories:** S-038 (builds on S-034 / ADR-0010 and S-035 / ADR-0011; replaced at S-018)

## Context
- S-038 adds a page where the owner pastes a YouTube link and an LRCLIB id and follows the song until
  it is published. Today the same capability exists only as `POST /api/songs`, `GET /api/songs/[id]`
  and `POST /api/songs/[id]/translation`, protected by the bearer token `SONGS_API_TOKEN` (ADR-0010).
- The token must never reach the browser (S-038 AC9). The app has no login until S-018, runs on
  `localhost` (`next dev` / `next start`) and hosting is undecided.
- Anyone who can trigger ingestion spends LRCLIB goodwill (licensing A1/A2 of S-034) and the Gemini
  free-tier quota (ADR-0011). So the page needs an access rule that fails closed (S-038 AC10).
- Next.js treats every Server Action as reachable by a direct POST, so a page-level check does not
  protect the actions; each action must check access itself
  (`node_modules/next/dist/docs/app/guides/data-security.md`, read 2026-12-19).
- Solo developer, personal use, no new dependency or external service wanted.

## Options considered
### Option A — Browser calls the route handlers through a server proxy that adds the token
- Pros: one entry point; the endpoints are reused byte for byte.
- Cons: a proxy that adds the token to any browser request is the same as publishing the token; it
  needs its own access rule anyway; an extra HTTP hop inside one process.

### Option B — Server Actions calling the same services, behind a default-off env flag
Actions call `startIngestion`, `getIngestionStatus` and `requestTranslation` directly (the services the
route handlers already use). Every action and the page first check `SONGS_ADD_FROM_BROWSER === "yes"`
(exact, case-sensitive, read at request time). Absent or any other value: the page shows
"no disponible" and the actions return `{ ok: false, code: "disabled" }` before reading input,
writing, or calling out.
- Pros: the token is never involved, so it cannot leak; no new dependency; same rules, same
  duplicate checks, same provenance; the gate is one tiny pure function, easy to test; off by default,
  so a fresh checkout or a deploy without the variable cannot be used to add songs.
- Cons: with the flag on, anyone who can reach the server can add songs; that is safe only while the
  app is on `localhost`. It is a deployment switch, not authentication.

### Option C — Same-machine check (loopback address or `Host` header)
- Pros: no variable to set.
- Cons: `Host` and forwarding headers are client-controlled; behind a proxy every request looks local;
  hard to test; false sense of security.

### Option D — Wait for S-018 login
- Pros: real authentication.
- Cons: blocks the owner's requested flow on a large, undecided story.

## Decision
We choose **Option B** because it keeps the token entirely on the server and needs no new dependency,
while failing closed: unless the owner sets `SONGS_ADD_FROM_BROWSER=yes` on the machine that runs the
app, nobody can add a song from the browser. The route handlers and their contracts stay unchanged.
The flag must never be set on an internet-reachable deploy; S-018 replaces it with an owner session
check inside the same gate function before any public deploy.

## Consequences
- Positive: one gate function (`src/server/auth/songs-add-gate.ts`) used by the page and every action;
  the token stays an API-only credential; ingestion and translation behavior is shared, not copied.
- Negative / risks: misconfiguring a future public deploy with the flag on would let visitors trigger
  ingestion and translation. Mitigated by the default-off rule, the S-018 checklist item below and
  the bounded LRCLIB queue and Gemini daily cap that already exist.
- Follow-up work (stories): S-018 replaces the flag check with an owner session check (same function,
  same call sites) and adds "flag absent in production" to the deploy checklist. Owner adds the name
  `SONGS_ADD_FROM_BROWSER=` to `.env.example` (agents may not edit `.env*`).

## Verification
- Integration tests: with the flag absent or not exactly `yes`, every action returns `disabled`, no
  record is written and the injected `fetch` is never called; the page renders the "no disponible"
  message without the form.
- Unit test: the gate accepts only the exact value `yes`.
- Revisit at S-018 (hosting and login), or earlier if the app ever runs anywhere but `localhost`.
