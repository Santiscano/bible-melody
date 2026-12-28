# ADR-0015: Lyric cards share the verse cards' source reference

- **Status:** Proposed (written under the owner's blanket request of 2026-12-28; the owner has not reviewed it)
- **Date:** 2026-12-28
- **Related stories:** S-013, S-010

## Context

`cards` has a unique index on `{ userId, sourceRef.chapterId, sourceRef.verseRef }`. A lyric card has neither a chapter nor a verse. Cards with both fields missing would collide, because MongoDB indexes a missing field as null.

## Options considered

- **A. New fields (`songId`, `lineIdx`) and a second partial index.** Cleaner names; needs the old index dropped and recreated as partial on Atlas.
- **B. Same two fields with song values.** One index, no migration; the field names say "chapter" and "verse" for a song.

## Decision

Option B: `chapterId = "YT:<video id>"`, `verseRef = "<video id>.<idx of the first line>"`, with `kind: "lyric"`. The snapshot carries `video` and `lyrics` instead of `audioUrl`. The song's offset is read at review time, not stored, because the learner can change it.

## Consequences

- Existing cards and indexes stay as they are.
- When a song is published again, each card follows its sentence: to the unit with the same words, wherever it is now, or to the unit in its place if at least half of the words are the same (a correction). A card whose sentence is gone, or whose new place is taken by another card, keeps its last snapshot.
