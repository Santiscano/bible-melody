---
id: S-014
title: "Psalms: the whole book, with a report"
type: feature
status: in-review
size: L
epic: Scale & polish
depends_on: [S-023, S-024]
adrs: [ADR-0003, ADR-0004, ADR-0005]
needs: []
created_at: 2026-12-28
---

# S-014 — Psalms: the whole book, with a report

## User story
As a learner, I want the 150 Psalms with audio and a faithful Spanish translation, so that I can listen to and mine them like the rest of the Bible.

## Context
The seed asked for all of John and the Psalms. John was completed in S-019, S-020 and S-021, so this story is the Psalms.

## Acceptance criteria
AC1 — Content
Given any of the 150 psalms
Then it passes `content check` (every verse has text, times, Spanish and phrase pairs that follow the rules)

AC2 — Speech that the recognizer leaves out
Given a part of a recording with voice where no word, or only impossible times, came back
Then that stretch is heard again, the good half of a part is kept, and a real silence is left alone

AC3 — Report
Given the batch is finished
Then this file says how many verses are doubtful, which cuts have no pause and which words were heard differently

## Out of scope
Publishing to Atlas (the owner's decision). Moving cuts by ear: the correction page (S-015) does it.

## Plan
Same pipeline as the other books, in single steps so that nothing is published: `ingest-text`, `ingest-audio`, `align`, `pairs`, `check`. Spanish written in the session by Claude. The recognizer fix is in `scripts/content/lib/recognize-parts.ts`.
Storage: about 1.5 MB of text and translations in MongoDB; the 395 MB of audio stay in `.data/` and never go to MongoDB.

## Licensing
(licensing-guardian, 2026-12-28)
- Text (bereanbible.com, BSB): OK, private and public.
- Audio (openbible.com, `david` folder): OK for private use; for a public release the files must be self-hosted, or permission asked to link to them.
- Spanish: OK, with the notice that it is a study translation made with AI.
Conditions: keep the attributions and do not name a narrator; store provenance; download one file at a time and only the chapters needed; use only the `david` folder; never fill a missing title from memory. The psalm titles are in the text and in the recording.

## Report (2026-12-28)
| | |
|---|---|
| Psalms and verses | 150 and 2,461 |
| Audio | 4.57 hours |
| `content check` | 150 pass |
| Confidence under 0.8 | 2 verses: 16:1 (start moved by hand to include "A Miktam") and 124:1 (title heard differently) |
| Silences over 3 s before a verse | none |

**Words heard differently (325 entries).** Read in full: compound words heard as two (choirmaster, firstborn), British spelling, names, and words that sound alike (sun/son). No sign of another version of the text.

**Cuts without a pause (44).** The narrator goes from one verse to the next without stopping. At about 14 the sound is low at the cut or within 300 ms of it (-46 dB or less). In the others a clip may keep a bit of the word next to it. They were measured, not listened to:
3:3, 3:5, 4:3, 7:6, 21:3, 32:6, 32:8, 39:12, 46:8, 49:16, 50:14, 52:4, 54:4, 55:3, 60:5, 62:5, 62:9, 66:5, 66:8, 67:2, 68:8, 68:33, 73:17, 75:4, 76:4, 80:2, 82:3, 83:9, 84:5, 84:9, 85:3, 87:7, 96:13, 98:9, 102:10, 114:6, 124:2-5, 140:4, 140:6, 140:9, 143:7.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1 | `content check PSA.1` to `PSA.150` | pass |
| AC2 | `tests/unit/recognize-parts.test.ts` | pass |
| AC3 | Report above | done |

## Handoffs
### orchestrator — 2026-12-28
- Six psalms (22, 25, 33, 35, 36, 113) lost their first verses in the recognizer. The code now hears them again; all six were aligned again.
- To publish: `pnpm content book PSA`. It skips the finished steps and writes to the database of `.env.local`.

## Review
- The recognizer fix (first version) was in the Gentle AI native review: approved, see S-013. Its later changes were not reviewed.
- Nobody but its author has reviewed the Spanish of the Psalms. The rules check form, not style or meaning: the page of S-016 is the place to review it.

## Owner decisions (2026-12-28)
- The owner asked for every pending story to be finished in one run. Gate 1 and Gate 2 are recorded under that blanket approval; no individual review of this story or plan took place. Gate 3 (merge) stays with the owner.
