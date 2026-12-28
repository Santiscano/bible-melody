---
id: S-001
title: "Scaffold the app, local database and test tooling"
type: chore
status: done
size: M
epic: Foundations
depends_on: [S-000]
adrs: [ADR-0008]
needs: []
created_at: 2026-12-17
closed_at: 2026-12-28
approval: "Gates 1 and 2 delegated by the owner on 2026-12-17 (build the first working version autonomously; no push)"
---

# S-001 — Scaffold the app, local database and test tooling

## User story
As the owner, I want one command to start the app and its database on my machine, so that I can use it without cloud accounts.

## Acceptance criteria
AC1 — Local database
Given a machine without Atlas or Docker
When I run `pnpm db:local`
Then a MongoDB server listens on 127.0.0.1:27017 and keeps its data in `.data/` between runs

AC2 — Configuration
Given a missing `MONGODB_URI`
When the server needs the database
Then it fails with a message naming the variable, and `.env.example` documents every variable

AC3 — Checks
Given a clean checkout
When I run `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build`
Then all pass

AC4 — Indexes
Given an empty database
When I run `pnpm db:indexes` twice
Then the ADR-0008 indexes exist and the second run changes nothing

## Out of scope
- Atlas cluster, deploy, GitHub CI (no remote yet).

## Plan
pnpm, Node 24 (`ts-fsrs` requires it), Zod schemas, cached MongoClient. The local database uses the `mongodb-memory-server` binary with a persistent path. `MONGODB_URI` switches to Atlas with no code change.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1 | Manual: `pnpm db:local` restarted, data kept | pass |
| AC2 | `tests/unit/config.test.ts` | pass |
| AC3 | Local run of the four commands | pass |
| AC4 | `tests/integration/learning.test.ts` | pass |

## Handoffs

## Review
### code-reviewer, loop 1 (2026-12-17): CHANGES_REQUESTED for the S-001..S-009 commit
- No open findings for this story.
- Implemented by the orchestrator, not by the assigned agents.
### code-reviewer, loop 2 (2026-12-17): APPROVE
