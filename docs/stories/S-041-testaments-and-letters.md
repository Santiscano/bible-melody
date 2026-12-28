---
id: S-041
title: "Bible by testament, and six letters of Paul"
type: feature
status: in-review
size: L
epic: Scale & polish
depends_on: [S-014, S-022, S-023]
adrs: [ADR-0009, ADR-0011]
needs: []
created_at: 2026-12-28
---

# S-041 — Bible by testament, and six letters of Paul

## User story

As a learner, I want the Bible split into Old and New Testament with the books in their usual order, and the letters from 1 Corinthians to Colossians, so that I find a book quickly and have more to listen to.

## Acceptance criteria

AC1 — Testaments
Given published books of both testaments
When I look at the menu or the home page
Then the books are under "Antiguo Testamento" and "Nuevo Testamento", each group of the menu can be closed on its own, and a testament without books is not shown

AC2 — Order
Given published books
Then each testament lists them in the order of the Bible, whatever the order they were published in

AC3 — Content
Given any chapter of 1 Corinthians, 2 Corinthians, Galatians, Ephesians, Philippians or Colossians
Then it passes `content check` (every verse has text, times, Spanish and phrase pairs that follow the rules)

## Plan

- `src/lib/library.ts`: `testament` on each book, `groupByTestament`. The order already came from `BIBLE_ORDER`. No change in the database.
- `Sidebar.tsx`: the collapsible group of the artists (S-040) becomes `Group`, shared with the testaments; testaments start open. Home page: one heading per testament.
- `scripts/content/catalog.ts`: the recording of a numbered book is `1Co`, not `1co`.
- Content: same source, recording and steps as S-014; Spanish written in the session by Claude. Nothing is published by this story's code.

Storage: about 0.9 MB of text and translations in MongoDB when published; the audio stays in `.data/`.

## Licensing

Same source, recording and conditions as S-014 (licensing-guardian, 2026-12-28). No new source.

## Report (2026-12-28)

|                                  |              |
| -------------------------------- | ------------ |
| Chapters and verses              | 49 and 1,197 |
| Audio                            | 2.76 hours   |
| `content check`                  | 49 pass      |
| Confidence under 0.8             | none         |
| Silences over 3 s before a verse | none         |

**Cuts without a pause (11).** Measured by the pipeline, not listened to: 1CO 3:21; 2CO 4:9, 5:3, 6:9; GAL 1:16, 5:21; EPH 3:19, 5:26; PHP 3:9; COL 1:6, 1:12.

**Words heard differently.** Read in full: British spelling, compound words heard as two, names, words that sound alike and short words. No sign of another version of the text.

## Test map

| AC  | Test                                                                           | Status |
| --- | ------------------------------------------------------------------------------ | ------ |
| AC1 | `tests/unit/library.test.ts`, `tests/component/sidebar.test.tsx` (S-041)       | pass   |
| AC2 | `tests/unit/library.test.ts` (S-041)                                           | pass   |
| AC3 | `content check` on the 49 chapters; `tests/unit/pipeline.test.ts` (audio name) | pass   |

The headings of the home page have no test of their own; they were looked at in a screenshot of the test data, which only holds the New Testament.

## Handoffs

### orchestrator — 2026-12-28

- Glossary: "lord it over" and "super-apostles", so that they are not read as "Lord" and "apostles".
- To publish: `pnpm content book 1CO`, and the same for 2CO, GAL, EPH, PHP and COL. It skips the finished steps and writes to the database of `.env.local`.
- Seen in the browser tests and not caused by this story: the server prints a Next.js warning about `new Date()` while prerendering `/songs/new` and `/songs/new/[id]`. The tests pass.

## Review

- Nobody but its author has reviewed the Spanish. The rules check form, not style or meaning.

## Owner decisions (2026-12-28)

- The owner asked directly for the split by testament, the order of the Bible and these six letters with their translations. Gates 1 and 2 are recorded under that request; the story and plan were not reviewed separately. Gate 3 (merge) stays with the owner.
