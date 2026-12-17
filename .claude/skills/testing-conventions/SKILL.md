---
name: testing-conventions
description: Testing strategy and conventions (AC-named tests, levels, fixtures, determinism, media fakes, MongoDB test setup, CI rules) for the Next.js app and content scripts. Use when writing tests, mapping acceptance criteria to tests, or reviewing test quality.
---

# Testing conventions

## Levels
| Level | Tool | Scope |
|-------|------|-------|
| Unit | Vitest, table-driven | `src/server/domain`, `src/lib`, script parsers (LRC, YouVersion payloads, alignment matching) |
| Integration | Vitest + `mongodb-memory-server` | repositories, services, route handlers (call the exported handler with a `Request`), server actions |
| Component | Vitest + Testing Library | player, review card, controls (with fake media) |
| E2E | Playwright | full app against a local MongoDB seeded with fixture data |

## Naming
Tests that prove an acceptance criterion include its ID: `it("AC2 …")`. Each story has a `## Test map` linking ACs to tests.

## Determinism
- Inject `now`; `vi.useFakeTimers()` / `vi.setSystemTime()`.
- Media: fake audio element / fake `YT.Player` exposing a controllable `currentTime`.
- No live network in CI. Fixtures in `tests/fixtures/` (recorded API JSON, LRC files, a ≤ 30 s audio clip, seed documents).
- Each integration test file gets a fresh in-memory database.

## Tags
Live/heavy tests (real alignment with whisper.cpp, real LLM translation, real network) live in `*.live.test.ts` and are excluded from CI (`pnpm test:live` runs them on demand).

## Seed data
`John 1:1–5` in the chosen version with timings and ES translations, plus one song with 8 LRC lines — used by e2e and demos (`pnpm db:seed:test`).

## Rules
- Red first: tests written from ACs fail before implementation.
- Never weaken assertions to go green; fix code or escalate the AC.
- Coverage is not a goal; every AC and every scheduler transition is.
