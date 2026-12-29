---
id: S-045
title: "Ezra to Esther, Job, Proverbs to Hosea"
type: feature
status: in-review
size: L
epic: Scale & polish
depends_on: [S-014, S-044]
adrs: [ADR-0009, ADR-0011, ADR-0017]
needs: []
created_at: 2026-12-29
---

# S-045 — Ezra to Esther, Job, Proverbs to Hosea

## User story

As a learner, I want Ezra, Nehemiah, Esther, Job, Proverbs, Ecclesiastes, Song of Solomon, Isaiah, Jeremiah, Lamentations, Ezekiel, Daniel and Hosea, so that I can listen to the wisdom books and the prophets with their Spanish.

## Acceptance criteria

AC1 — Content
Given any chapter of these 13 books
Then it passes `content check` (every verse has text, times, Spanish and phrase pairs that follow the rules)

AC2 — The text says what the recording says
Given a verse that the narrator reads with other words
Then the English and the Spanish follow the recording, as ADR-0017 says

AC3 — Long texts do not stop the recognition
Given a part of the audio whose written and offered words exceed what the recognizer takes
Then the offer is cut to the limit, and the chapter is aligned

## Plan

- Same procedure as S-044: six agents write the Spanish of different books with `scripts/content/prompts/session_guide.md` and `scripts/content/names.json`; two processes recognize the speech on the graphics card (`ASR_GPU=1`), each restarted every 8 chapters.
- `names.json`: 425 new names. `session_guide.md`: terms for poetry, wisdom and prophets. `glossary.json`: "Send word" also accepts "Envía un mensaje".
- `speculate.ts`: never offer more than 448 tokens (EZR.7 and EST.8 stopped the graphics card with an error).

## Licensing

Same source, recording and conditions as S-014.

## Report (2026-12-29)

|                                  |                                         |
| -------------------------------- | --------------------------------------- |
| Chapters and verses              | 323 and 7,814                           |
| Audio                            | 20.45 hours                             |
| `content check`                  | 323 pass                                |
| Confidence under 0.8             | 126 verses, most of them lists of names |
| Silences over 3 s before a verse | none                                    |
| Atlas                            | 25.1 MB of data in total (was 18.3)     |

**Text changed to follow the recording:** none. About 50 verses with doubtful words were cut out and heard again with three recognition models: they were words that sound alike or run together. Small differences left as published: EZK 10:3 (were/was), JOB 18:11 (harass his/harasses), EZK 4:8 (ropes/rope), JER 48:41 (strongholds/stronghold). No person has listened to the recordings.

**Limits set by hand** on the pauses measured in the recording. They live in the local `align.json`: aligning those chapters again loses them.

- The first verse started in the spoken heading, or after its first words: PRO.23, ECC.4, ISA.1, ISA.6, ISA.22, ISA.29, ISA.46, ISA.47, ISA.56, JER.13, LAM.3, EZK.8, EZK.21, HOS.3, JOB.20, JOB.35.
- The verse started 0.3 to 0.8 s after its first word: EZR.2.67, PRO.16.22, PRO.20.28, ISA.34.16, JER.3.14, JER.3.22, JER.23.8, JER.23.32, JER.24.3, JER.40.13, JER.43.5, JER.44.19, JER.46.9, EZK.36.6, NEH.7.69.
- The limit cut a word: NEH.5.8, NEH.6.6, EZK.41.10.
- The recognizer skipped the verses: HOS.10.1-3. The words are in the recording (three models hear them). Their confidence was set to 1 by hand.

**Cuts without a pause (32).** Measured, not listened to: EZR.8.3, EZR.9.6, JOB.1.21, JOB.3.14, PRO.1.6, PRO.20.27, ISA.28.12, ISA.38.3, JER.2.35, JER.33.11, JER.39.14, JER.41.18, JER.46.2, JER.47.3, JER.51.62, EZK.7.6, EZK.13.18, EZK.19.2, EZK.21.3, EZK.23.6, EZK.28.2, EZK.41.10, EZK.41.24, DAN.2.20, DAN.8.19, HOS.4.11, NEH.2.3, NEH.4.2, NEH.4.17, NEH.5.8, NEH.6.6, NEH.13.7.

## Test map

| AC  | Test                                                                             | Status |
| --- | -------------------------------------------------------------------------------- | ------ |
| AC1 | `content check` on the 323 chapters                                              | pass   |
| AC2 | Comparison of heard and written words (local scripts); no verse needed a change  | pass   |
| AC3 | `tests/unit/speculate.test.ts`                                                   | pass   |

Full run on 2026-12-29: Vitest 1,261 passed; Playwright 66 passed, 1 skipped; types, lint and build pass.

## Handoffs

### orchestrator — 2026-12-29

- Published to Atlas: the 13 books, 323 chapters and 7,814 verses, compared with the local files without differences.

## Review

- The Spanish was checked by rules, and by reading samples from most of the books. Nobody has reviewed it in full, and no separate code review was run.

## Limits corrected in books published before (2026-12-29)

The same two errors were in earlier books. All of them were scanned, John, Acts and Romans included. Each new start was heard again: the verse is complete from there, and only the heading or the verse before is left out. Published again to Atlas: 60 chapters, where only the times of 94 verses changed.

- First verse, started in the spoken heading or after its first words (32): 1KI.21, 1SA.7, 1SA.9, 2CH.11, 2CO.2, 3JN.1, ACT.12, DEU.29, DEU.9, EXO.19, EXO.25, EXO.9, GEN.38, JOS.8, LEV.18, LEV.19, LEV.8, LUK.10, LUK.23, LUK.5, MRK.3, NUM.1, NUM.10, NUM.3, NUM.6, PSA.100, PSA.116, PSA.73, PSA.82, PSA.87, PSA.92, ROM.7.
- Verse that started late (31): 1CH.7.25, 1CO.3.21, 1KI.11.12, 1KI.14.21, 1SA.15.16, 1SA.28.20, 1TI.3.10, 2CH.19.8, 2CH.23.18, 2CH.30.11, 2CH.35.9, 2CH.9.19, 2CO.4.9, 2CO.6.9, 2SA.12.26, 2SA.2.8, 2SA.5.7, DEU.9.6, EXO.16.29, EXO.27.6, GEN.29.21, HEB.10.3, LUK.17.32, LUK.5.38, MAT.14.22, MRK.1.20, MRK.13.35, MRK.3.8, PSA.50.14, ROM.5.14, TIT.1.8.

These limits also live only in the local `align.json`.

## Follow-ups

- `snapToSilence` (`scripts/content/lib/align.ts`) causes the late starts: it only looks for a pause up to 500 ms before the recognized start, and recognized starts can be later than that. Until it is fixed, every new book needs the same scan.

## Owner decisions (2026-12-29)

- The owner asked for these books with the same procedure as S-044, and then added Nehemiah. Gates 1 and 2 are recorded under that request; the story and plan were not reviewed separately. Gate 3 (merge) stays with the owner.
- After the 13 books were published, the owner asked to correct the limits of the earlier books and publish them again.
