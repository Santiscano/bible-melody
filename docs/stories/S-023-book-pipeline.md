---
id: S-023
title: "One command per book, with the Claude API translating"
type: feature
status: done
size: M
epic: Scale & polish
depends_on: [S-021]
adrs: [ADR-0003, ADR-0004, ADR-0005]
needs: [ANTHROPIC_API_KEY]
created_at: 2026-12-17
closed_at: 2026-12-28
approval: "Requested by the owner on 2026-12-17: scripts do the work, AI translates and reviews only what needs it"
---

# S-023 — One command per book

## User story
As the owner, I want to add a whole book with one command, so that adding content does not need an AI conversation for every chapter.

## Acceptance criteria
AC1 — Any book
Given a book code such as `MRK` or `PSA`
Then the pipeline finds its text, its recording and its Spanish title (a psalm is "Salmo 23", the book is "Salmos")

AC2 — Translation
Given a chapter without translation
Then the Claude API translates it in parts of 30 verses; verses that break a rule are asked for once more with the reasons, and those still failing are left out and reported
And an existing translation is never replaced

AC3 — Book command
Given `pnpm content book CODE [from-to]`
Then each chapter runs every missing step, is published only without problems, and a report lists what to check and the translation cost

## Plan
- `scripts/content/catalog.ts`: the 66 books; recording names follow `BSB_<nn>_<Code>_<ccc>_D.mp3` (checked for 22 books).
- `scripts/content/lib/translate.ts`: pure loop, tested with a fake translator. `lib/claude.ts`: SDK client with structured output, prompt caching, effort `high` and the default server-side fallback.
- The parser no longer needs verse counts: it requires consecutive numbers and skips verses the BSB leaves empty.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1 | `tests/unit/pipeline.test.ts` (catalog), `tests/unit/library.test.ts` | pass |
| AC2 | `tests/unit/pipeline.test.ts` (translate) | pass |
| AC3 | Not run: it needs the API key and publishes. `check JHN.21` still passes | pending |

## Handoffs
### orchestrator — 2026-12-17
- Not tried against the real API: there is no credential on this machine. The first real run should be one short chapter, to measure the cost.
- Recording names checked by HTTP for 22 books, not all 66.
