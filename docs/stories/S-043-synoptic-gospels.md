---
id: S-043
title: "Matthew, Mark and Luke"
type: feature
status: in-review
size: L
epic: Scale & polish
depends_on: [S-014, S-023, S-042]
adrs: [ADR-0009, ADR-0011]
needs: []
created_at: 2026-12-28
---

# S-043 — Matthew, Mark and Luke

## User story

As a learner, I want the complete gospels of Matthew, Mark and Luke, so that I can listen to the life of Jesus with its Spanish.

## Acceptance criteria

AC1 — Content
Given any chapter of Matthew, Mark or Luke
Then it passes `content check` (every verse has text, times, Spanish and phrase pairs that follow the rules)

## Plan

- Content: same source, recording and steps as S-014; Spanish written in the session by Claude. Parallel passages use the same Spanish where the English is the same.
- `scripts/content/glossary.json`: "Caesarea Philippi" is "Cesarea de Filipo"; the entry for "Philippi" is the city of the letters.
- `scripts/content/cli.ts`: `pairs` recorded the model of the API translator. It now records the model that writes the Spanish in the session. Chapters published before this story keep the old value.

Storage: text, translations and times of 2,890 verses in MongoDB; the audio stays in `.data/`.

## Licensing

Same source, recording and conditions as S-014. No new source.

## Report (2026-12-28)

|                                  |                                 |
| -------------------------------- | ------------------------------- |
| Chapters and verses              | 68 and 2,890                    |
| Audio                            | 6.48 hours                      |
| `content check`                  | 68 pass                         |
| Confidence under 0.8             | MAT 1:4 (0.76), MRK 14:8 (0.67) |
| Silences over 3 s before a verse | none                            |

**Cuts without a pause (22).** Measured by the pipeline, not listened to: MAT 3:2, 11:3, 14:7, 14:22, 19:5, 21:2, 26:68, 27:40; MRK 1:20, 3:8, 5:23, 6:49, 7:35, 11:2, 13:35; LUK 1:74, 5:38, 17:13, 17:32, 19:30, 19:42, 24:34.

**Unusual pace (8).** Between 4.5 and 5.1 words per second: MAT 27:18; MRK 13:16, 14:26; LUK 1:62, 2:31, 15:26, 21:38, 24:43.

**Words heard differently.** Read in full: British spelling, names, numbers, compound words and words that sound alike. Eight verses could have been another wording, so each was cut out and recognized again:

- MAT 12:2, 26:7, 26:65; MRK 11:32, 14:8; LUK 4:27, 4:34: the second pass heard the same words as the text.
- MRK 6:3: the text says "Joses" and the recognizer heard "Joseph" both times. The name ends in a sound as strong as the final "s" of "James" in the same verse, which fits "Joses". Nobody has listened to it.

## Test map

| AC  | Test                               | Status |
| --- | ---------------------------------- | ------ |
| AC1 | `content check` on the 68 chapters | pass   |

Full run on 2026-12-28: Vitest 1,245 passed; Playwright 66 passed, 1 skipped; types, lint and build pass. The model recorded by `pairs` has no test of its own.

## Handoffs

### orchestrator — 2026-12-28

- Published to Atlas: the 3 books, 68 chapters and 2,890 verses, compared with the local files without differences.

## Review

- Nobody but its author has reviewed the Spanish. The rules check form, not style or meaning.

## Owner decisions (2026-12-28)

- The owner asked directly for these books, and to publish them when finished. Gates 1 and 2 are recorded under that request; the story and plan were not reviewed separately. Gate 3 (merge) stays with the owner.
