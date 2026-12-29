---
id: S-044
title: "Genesis to 2 Chronicles"
type: feature
status: in-review
size: L
epic: Scale & polish
depends_on: [S-014, S-023, S-043]
adrs: [ADR-0009, ADR-0011, ADR-0017]
needs: []
created_at: 2026-12-28
---

# S-044 — Genesis to 2 Chronicles

## User story

As a learner, I want the first 14 books of the Old Testament, so that I can listen to the story of Israel with its Spanish.

## Acceptance criteria

AC1 — Content
Given any chapter from Genesis to 2 Chronicles
Then it passes `content check` (every verse has text, times, Spanish and phrase pairs that follow the rules)

AC2 — Same recognition, faster
Given the known text of a chapter
When its recording is recognized
Then the model still decides every word, and the text only makes it faster

AC3 — The text says what the recording says
Given a verse that the narrator reads with other words
Then the English and the Spanish follow the recording, and the published text and the source of the change are kept

## Plan

- Spanish: five agents of the same model wrote different books at the same time, with one guide (`scripts/content/prompts/session_guide.md`) and one list of names (`scripts/content/names.json`). Each wrote only its own files; the glossary, git and the database stayed with the orchestrator.
- `lib/speculate.ts`, `lib/recognize.ts`: the text of the chapter is offered to Whisper many tokens per pass, and the first one it does not agree with drops the rest. `ASR_GPU=1` uses the graphics card (Windows, DirectML). Two or three processes are the limit of an 8 GB card and 32 GB of memory.
- `lib/align.ts`: ignores a word marked long after the next one, and starts a verse at its first word when two words are heard as one.
- `lib/recorded.ts`, `recorded-text.json`: ADR-0017.
- `glossary.json`: "sent word" and "send word" accept "un mensaje"; "son-in-law" is "yerno".

Storage after publishing: the whole database has 18.3 MB of data, 8.5 MB stored, of 512 MB.

## Licensing

Same source, recording and conditions as S-014. The BSB is in the public domain, which allows the changes of ADR-0017. The decoder file for the graphics card comes from the repository of the same model. No `licensing-guardian` review was run.

## Report (2026-12-28)

|                                  |                                              |
| -------------------------------- | -------------------------------------------- |
| Chapters and verses              | 403 and 12,017                               |
| Audio                            | 32.79 hours                                  |
| `content check`                  | 403 pass                                     |
| Confidence under 0.8             | 388 verses, most of them lists of names      |
| Silences over 3 s before a verse | none                                         |
| Unusual pace                     | 16 verses                                    |

**Text changed to follow the recording (ADR-0017).** EXO 26:37 and JUD 1:11 (published in S-042) use the wording of an earlier edition. NUM 33:51 and JOS 2:24 have words found only in the recording.

**Limits set by hand** on the pauses measured in the recording: 1KI 7:40, 2CH 4:11, 2CH 30:19, JOS 15:27, JOS 15:34, JOS 21:24, 2KI 6:7, 1CH 8:8, NUM 31:33, NUM 31:34. They live in the local `align.json`: aligning those chapters again loses them.

**Cuts without a pause (82).** Measured by the pipeline, not listened to: GEN.19.2, GEN.23.18, GEN.24.65, GEN.26.29, GEN.29.21, GEN.32.14, GEN.48.4, GEN.50.5, EXO.15.26, EXO.16.29, EXO.26.21, EXO.27.6, EXO.29.36, EXO.30.24, NUM.4.47, NUM.5.13, NUM.16.2, NUM.25.11, NUM.27.2, NUM.31.49, DEU.1.20, DEU.4.16, DEU.9.6, DEU.13.13, DEU.28.57, JOS.2.9, JOS.2.13, JOS.2.18, JOS.8.4, JOS.21.2, JOS.21.10, JOS.22.8, JDG.5.11, JDG.11.15, RUT.1.10, 1SA.1.14, 1SA.7.8, 1SA.15.16, 1SA.23.17, 1SA.24.9, 1SA.24.17, 1SA.25.6, 1SA.25.19, 1SA.28.20, 2SA.2.8, 2SA.5.7, 2SA.12.25, 2SA.12.26, 2SA.14.11, 2SA.19.19, 2SA.23.33, 1KI.1.48, 1KI.8.15, 1KI.11.12, 1KI.14.21, 1KI.20.3, 2KI.5.12, 2KI.11.5, 2KI.22.16, 2KI.25.20, 1CH.7.25, 1CH.8.2, 1CH.11.19, 1CH.12.11, 1CH.12.12, 1CH.16.6, 1CH.17.10, 1CH.21.12, 1CH.24.13, 1CH.24.14, 2CH.2.9, 2CH.6.4, 2CH.9.19, 2CH.12.3, 2CH.19.8, 2CH.20.6, 2CH.23.18, 2CH.30.11, 2CH.30.19, 2CH.34.20, 2CH.35.9, 2CH.36.18.

**Words heard differently.** Filtered by script and the rest read: spelling, names, numbers and words that sound alike. Small differences left as published: LEV 25:46 (as/his), NUM 21:9 (was/is), NUM 25:8 (the/his), JDG 1:26 (a/the), JDG 7:5 (lap/lapped, kneel/kneeled), 2KI 13:11 (that/the). No person has listened to the recordings.

## Test map

| AC  | Test                                                                     | Status |
| --- | ------------------------------------------------------------------------ | ------ |
| AC1 | `content check` on the 403 chapters; `tests/unit/align-edges.test.ts`    | pass   |
| AC2 | `tests/unit/speculate.test.ts`                                           | pass   |
| AC3 | `tests/unit/recorded-text.test.ts`                                       | pass   |

Before using the faster recognition, its verse starts were compared with the stored ones in five published chapters: none differs by more than 50 ms.

Full run on 2026-12-28: Vitest 1,260 passed; Playwright 66 passed, 1 skipped; types, lint and build pass. The part that runs on the graphics card has no automated test.

## Handoffs

### orchestrator — 2026-12-28

- Published to Atlas: the 14 books and Jude, 404 chapters and 12,042 verses, compared with the local files without differences.

## Review

- The Spanish was checked by rules, and by reading samples of each agent. Nobody has reviewed it in full.

## Owner decisions (2026-12-28)

- The owner asked for these books, for parallel work, and to publish them when finished. Gates 1 and 2 are recorded under that request; the story and plan were not reviewed separately. Gate 3 (merge) stays with the owner.
- The owner asked to change the text and the Spanish of the verses that differ, instead of leaving them out.
