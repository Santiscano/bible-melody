---
id: S-002
title: "Ingest John 1 text with provenance"
type: feature
status: done
size: S
epic: Foundations
depends_on: [S-001]
adrs: [ADR-0003]
needs: []
created_at: 2026-12-17
closed_at: 2026-12-28
approval: "Gates 1 and 2 delegated by the owner on 2026-12-17 (build the first working version autonomously; no push)"
---

# S-002 — Ingest John 1 text with provenance

## User story
As a learner, I want John 1 in the chosen English version, so that I read exactly what the source publishes.

## Acceptance criteria
AC1 — Parse
Given the BSB text file
When John 1 is ingested
Then 51 verses are produced with refs `JHN.1.1`–`JHN.1.51` and text identical to the source

AC2 — Provenance
Given an ingested chapter
Then it stores source, version, license, url and fetchedAt

AC3 — Incomplete source
Given a file with a missing verse
When it is parsed
Then ingestion fails and names the chapter

## Out of scope
- Other chapters in bulk (S-014), headings and footnotes.

## Plan
`pnpm content ingest-text` (`scripts/content/cli.ts`, `lib/bsb.ts`); download cached in `scripts/content/data/` (gitignored).

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1, AC3 | `tests/unit/content.test.ts` | pass |
| AC2 | Zod `Provenance` enforced by `publishChapter` | pass |

## Handoffs

## Review
### code-reviewer, loop 1 (2026-12-17): CHANGES_REQUESTED for the S-001..S-009 commit
- No open findings for this story.
- Implemented by the orchestrator, not by the assigned agents.
### code-reviewer, loop 2 (2026-12-17): APPROVE
