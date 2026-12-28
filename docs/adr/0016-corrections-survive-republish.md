# ADR-0016: Corrections made in the app survive a new publication

- **Status:** Proposed (written under the owner's blanket request of 2026-12-28; the owner has not reviewed it)
- **Date:** 2026-12-28
- **Related stories:** S-015, S-016

## Context
Content is built from local files and published over the document in MongoDB. Corrections are made in the app, on the published document, so publishing again would erase them.

## Options considered
- **A. Write corrections back to the local files.** The app does not run where the files are once it is hosted.
- **B. A separate corrections collection, merged when reading.** Every reader pays for a rare case.
- **C. Merge when publishing.** The stored document says what was corrected (`timingMethod: "manual"`, `translation.reviewed`).

## Decision
Option C, in the pure functions `keepChapterCorrections` and `keepSongCorrections`:
- Reviewed Spanish stays while the English of that verse or line is identical.
- If any time was corrected, all times of the chapter stay, while the recording (URL and duration) and all the English are identical. Mixing two alignments could make verses overlap.

## Consequences
- The local files no longer hold the final version of corrected content: MongoDB does. A database backup matters more.
- A better alignment does not reach a chapter with corrected times unless those are undone first.
