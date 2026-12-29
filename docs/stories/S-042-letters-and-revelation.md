---
id: S-042
title: "The rest of the letters, and Revelation"
type: feature
status: in-review
size: L
epic: Scale & polish
depends_on: [S-014, S-023, S-041]
adrs: [ADR-0009, ADR-0011]
needs: []
created_at: 2026-12-28
---

# S-042 — The rest of the letters, and Revelation

## User story

As a learner, I want the books from 1 Thessalonians to Revelation, so that I can listen to the letters and the end of the New Testament with their Spanish.

## Acceptance criteria

AC1 — Content
Given any chapter of 1–2 Thessalonians, 1–2 Timothy, Titus, Philemon, Hebrews, James, 1–2 Peter, 1–3 John, Jude or Revelation
Then it passes `content check` (every verse has text, times, Spanish and phrase pairs that follow the rules)

AC2 — Titus
Given a chapter of Titus
Then its recording is found under the name the provider uses, `Tts`

## Plan

- `scripts/content/catalog.ts`: Titus is `Tts` in the audio file names. All 66 books were compared with the provider's list; it is the only exception.
- Content: same source, recording and steps as S-014; Spanish written in the session by Claude.

Storage: about 1.2 MB of text and translations in MongoDB; the audio stays in `.data/`.

## Licensing

Same source, recording and conditions as S-014. No new source.

## Report (2026-12-28)

|                                  |                 |
| -------------------------------- | --------------- |
| Chapters and verses              | 78 and 1,541    |
| Audio                            | 3.97 hours      |
| `content check`                  | 78 pass         |
| Confidence under 0.8             | JAS 3:11 (0.67) |
| Silences over 3 s before a verse | none            |

**JAS 3:11.** "Fresh water" and "salt water" were heard as one word each, which lowers the score.

**Cuts without a pause (18).** Measured by the pipeline, not listened to: 2TH 1:8; 1TI 3:10, 3:15; TIT 1:8, 1:14; HEB 6:14, 10:3, 12:23; JAS 2:16; 1PE 1:2; 2JN 1:2; JUD 1:15; REV 7:12, 9:14, 11:17, 18:16, 20:3, 22:2.

**Words heard differently.** Read in full: British spelling, names, numbers, compound words, words that sound alike and short words, with one exception:

- **JUD 1:11**: the text says "they have rushed for profit into the error of Balaam"; the recognizer heard "rushed headlong". The recording seems to read another wording. Nobody has listened to it yet.

## Test map

| AC  | Test                                  | Status |
| --- | ------------------------------------- | ------ |
| AC1 | `content check` on the 78 chapters    | pass   |
| AC2 | `tests/unit/pipeline.test.ts` (S-042) | pass   |

## Handoffs

### orchestrator — 2026-12-28

- Published to Atlas: the 15 books, 78 chapters and 1,541 verses, compared with the local files without differences.
- Jude was held first because of 1:11 (golden rule 6). The owner approved publishing it with that difference on 2026-12-28.

## Review

- Nobody but its author has reviewed the Spanish. The rules check form, not style or meaning.

## Owner decisions (2026-12-28)

- The owner asked directly for these books, and to publish them if the tests passed and everything was right. Gates 1 and 2 are recorded under that request; the story and plan were not reviewed separately. Gate 3 (merge) stays with the owner.
- JUD 1:11: solved in S-044. An earlier edition of the BSB has the words of the recording, and the text now follows it (ADR-0017).
