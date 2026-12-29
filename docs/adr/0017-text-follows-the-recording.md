# ADR-0017: The text follows the recording where they differ

- **Status:** Accepted (2026-12-28), requested by the owner
- **Date:** 2026-12-28
- **Related stories:** S-042, S-044

## Context
Audio and text must be the same version (golden rule 6). In a few verses the narrator does not read the published BSB text: he reads another edition of it, or says words that no edition consulted has. The recording cannot be edited; the text can, and the BSB is in the public domain.

## Options considered
- **A. Keep the published text.** The learner reads something that is not heard, which is what this app must avoid.
- **B. Leave those chapters out.** Whole chapters lost for one phrase.
- **C. Write what the recording says, in a list with the published text and the source of each change.**

## Decision
Option C. `scripts/content/recorded-text.json` holds, by verse, the `published` text, the `recorded` text and its `source`. `ingest-text` applies it, and stops if the published text is no longer the one that was compared. The Spanish translates the recorded text (golden rule 5).

A change enters the list only when the words come from a published edition or were heard the same by several recognition models. They are never written from memory (golden rule 4). Words that only sound alike are not changed.

## Consequences
- In NUM 33:51 and JOS 2:24 the app shows words that were not found in the printed editions consulted. The app does not mark them for the learner.
- To undo a change, remove its entry, run `ingest-text`, `pairs` and `align` for the chapter, and publish it.

## Verification
`tests/unit/recorded-text.test.ts`.
