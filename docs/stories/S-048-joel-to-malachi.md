---
id: S-048
title: "Joel to Malachi"
type: feature
status: in-review
size: M
epic: Scale & polish
depends_on: [S-014, S-045]
adrs: [ADR-0009, ADR-0011, ADR-0017]
needs: []
created_at: 2026-12-29
---

# S-048 — Joel to Malachi

## User story

As a learner, I want Joel, Amos, Obadiah, Jonah, Micah, Nahum, Habakkuk, Zephaniah, Haggai, Zechariah and Malachi, so that I can listen to the last prophets with their Spanish.

## Acceptance criteria

AC1 — Content
Given any chapter of these 11 books
Then it passes `content check` (every verse has text, times, Spanish and phrase pairs that follow the rules)

AC2 — The text says what the recording says
Given a verse that the narrator reads with other words
Then the English and the Spanish follow the recording, as ADR-0017 says

AC3 — The Bible is complete
Given the published chapters
Then they are the 66 books and 1,189 chapters

## Plan

- Same procedure as S-045, no change in the code: three agents write the Spanish with `scripts/content/prompts/session_guide.md` and `scripts/content/names.json`; two processes recognize the speech on the graphics card.
- `names.json`: 29 new names. `session_guide.md`: terms for the minor prophets.

## Licensing

Same source, recording and conditions as S-014.

## Report (2026-12-29)

|                                  |                                     |
| -------------------------------- | ----------------------------------- |
| Chapters and verses              | 53 and 853                          |
| Audio                            | 2.51 hours                          |
| `content check`                  | 53 pass                             |
| Confidence under 0.8             | 1 verse (HAG.2.1)                   |
| Silences over 3 s before a verse | none                                |
| Atlas                            | 25.8 MB of data in total (was 25.1) |

**Text changed to follow the recording:** none. 14 verses with doubtful words were heard again with three recognition models: they were words that sound alike or run together. NAM 3:3 stays "horseman" (the models hear "horsemen", which sounds almost the same; openbible.com and biblehub.com print "horseman"). No person has listened to the recordings.

**Limits set by hand** on the pauses or the loudness measured in the recording, and heard again. They live in the local `align.json`: aligning those chapters again loses them.

- First verse, started in the spoken heading: AMO.1, ZEC.12.
- Verse that started late or cut a word: JOL.2.6, HAG.1.2, ZEC.2.4, JON.2.2.

## Test map

| AC  | Test                                                                            | Status |
| --- | ------------------------------------------------------------------------------- | ------ |
| AC1 | `content check` on the 53 chapters                                              | pass   |
| AC2 | Comparison of heard and written words (local scripts); no verse needed a change | pass   |
| AC3 | Count of the published chapters in Atlas: 66 books, 1,189 chapters              | pass   |

Full run on 2026-12-29: Vitest 1,261 passed; Playwright 66 passed, 1 skipped; types, lint and build pass.

## Handoffs

### orchestrator — 2026-12-29

- Published to Atlas: the 11 books, 53 chapters and 853 verses, compared with the local files without differences.

## Review

- The Spanish was checked by rules, and by reading samples of 9 chapters. Nobody has reviewed it in full, and no separate code review was run.

## Owner decisions (2026-12-29)

- The owner asked to continue with these books. Gates 1 and 2 are recorded under that request; the story and plan were not reviewed separately. Gate 3 (merge) stays with the owner.
