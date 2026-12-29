---
id: S-049
title: "Read the session clock only for a real request"
type: bug
status: in-review
size: S
epic: Scale & polish
depends_on: [S-018]
adrs: []
needs: []
created_at: 2026-12-29
---

# S-049 — Read the session clock only for a real request

## User story

As a learner, I want the pages to open without errors, so that I can move between chapters and songs while signed in.

## Context

`next dev` reported that `getCurrentUser` (`src/server/auth/session.ts`) reads `new Date()` while Next prerenders the app layout. `cookies()` can also resolve while Next prerenders for a link, so it does not guarantee that the clock is the one of a real request.

## Acceptance criteria

AC1 — The clock waits for the request
Given a signed-in user
When Next prerenders a page for a link
Then the session clock is read only when the real request arrives
And the prerender error does not appear

AC2 — An expired session is still rejected
Given a session that is live during the prerender and expired when the request arrives
Then there is no signed-in user

## Out of scope

- Session length, renewal and the login screen.

## Plan

- `getCurrentUser` awaits `io()` (`next/cache`) between the cookie and `new Date()`, as the installed Next 16.5.3 guide says (`node_modules/next/dist/docs/app/api-reference/functions/io.md`).
- No change in the data model, dependencies or copy.

## Test map

| AC | Test | Status |
|----|------|--------|
| AC1, AC2 | `tests/integration/auth-session.test.ts`: "reads the clock only after io(), so a prerendered time never decides about a session" | red without the fix, green with it |
| AC1 | Manual, on the running `next dev`: `/songs/new` with and without the fix | error without the fix, none with it |

## Handoffs

### Claude — 2026-12-29

- Changed: `getCurrentUser` and its integration test.
- Checks: Vitest 1,246 passed; types and lint with 0 errors; build passed; Playwright 66 passed, 1 skipped.
- Limit: the automated test replaces `io()`, so it proves the order of the calls, not the real prerender. The prerender itself was checked by hand in `next dev`.

## Review

- Gentle AI review (risk, resilience, readability, reliability): approved, 0 findings. Static, it ran no tests.
- `code-reviewer` and `qa-engineer` were not run.

## Follow-ups

- `forMenu` in `src/app/(app)/layout.tsx` logs "The menu could not load the books/songs" when Next ends a prerender. The build already logged it for `cookies()`; prefetches now also log it for `io()` (79 times each for books and songs in one Playwright run). All the tests pass with it, but it can hide a real database error in the log. The handler should let Next's own rejections through.
