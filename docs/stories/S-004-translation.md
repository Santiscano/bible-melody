---
id: S-004
title: "Spanish mirror translation of John 1"
type: feature
status: done
size: M
epic: Foundations
depends_on: [S-002]
adrs: [ADR-0004]
needs: []
created_at: 2026-12-17
closed_at: 2026-12-28
approval: "Gates 1 and 2 delegated by the owner on 2026-12-17 (build the first working version autonomously; no push)"
---

# S-004 — Spanish mirror translation of John 1

## User story
As a learner, I want a faithful Spanish mirror of each verse, so that I understand every English phrase.

## Acceptance criteria
AC1 — Coverage
Given John 1
Then all 51 verses have Spanish text and 1 or more phrase pairs

AC2 — Reconstruction
Given a verse
Then its English phrases joined equal the English verse, and its Spanish phrases joined equal the Spanish text, ignoring case, spaces and punctuation

AC3 — Validation
Given a translation that breaks a validator (reconstruction, length ratio, glossary, forbidden pattern)
Then publishing fails and names the verse and the rule

AC4 — Origin
Then each verse stores method, model, promptVersion and `reviewed: false`

## Out of scope
- Translation editing UI (S-016), an API client (no ANTHROPIC_API_KEY yet).

## Plan
Claude produces the JSON from the ingested text; validators run on every publish. The file is content, so it is gitignored.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1-AC4 | `tests/unit/content.test.ts`; real run of `pnpm content check` | pass |

## Handoffs

## Review
### code-reviewer, loop 1 (2026-12-17): CHANGES_REQUESTED for the S-001..S-009 commit
- No open findings for this story.
- Implemented by the orchestrator, not by the assigned agents.
### code-reviewer, loop 2 (2026-12-17): APPROVE
