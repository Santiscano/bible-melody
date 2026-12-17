---
id: S-011
title: "Songs: YouTube video with synced English and Spanish lyrics"
type: feature
status: done
size: L
epic: Songs
depends_on: [S-022]
adrs: [ADR-0004, ADR-0006, ADR-0008]
needs: []
created_at: 2026-12-17
approval: "Requested by the owner on 2026-12-17 with four TAYA videos. Merges S-011 and S-012; saving lines to the deck stays in S-013."
---

# S-011 — Songs with synced lyrics

## User story

As a learner, I want to watch a worship song while its English lyrics and their Spanish translation light up line by line, so that I understand it and learn its English by ear.

## Acceptance criteria

AC1 — Adding a song
Given a YouTube link and an LRCLIB entry
Then the pipeline keeps only the video id (any other host or link is refused), reads the title from YouTube, turns the synced lyrics into lines with start and end times, and publishes the song with its translation and provenance

AC2 — Song page
Given a published song
Then its page shows the YouTube player, always visible, and below or beside it every lyric line in English with its Spanish translation
And the attribution texts required by the licence check are shown

AC3 — Sync
Given the video is playing
Then the current line is highlighted and follows the video
And choosing a line moves the video to it and plays

AC4 — Offset
Given the lyrics run early or late
Then the learner can move them by 0.25 s steps, and the song keeps that setting

AC5 — Navigation
Given published songs
Then Canciones in the sidebar and the home page list them

AC6 — Unavailable video
Given YouTube cannot play the video
Then the page says so and the lyrics stay readable

## Out of scope

- Saving lyric lines to the deck and reviewing them (S-013).
- Tap-to-sync for songs without synced lyrics.

## Plan

- `src/lib/youtube.ts`: link parsing (pure) and the IFrame API loader. `scripts/content/lib/lrc.ts`: LRC parser (pure).
- `songs` collection as in ADR-0008, `_id` = video id. Server action `saveSongOffset`.
- `SongPlayer` client component: the player keeps at least 200×200 px, autoplay off, `origin` set.
- Pipeline: `song-ingest <url> <lrclibId>`, `song-translate`, `song-check`, `song-publish`. Lyrics and translations stay in gitignored files and the private database.
- Tests use invented lines only; e2e replaces the YouTube script with a fake player.

## Licensing

Verdict by `licensing-guardian`, 2026-12-17. Terms checked that day.

| Item                                                        | Source                                                     | Private v1       | Public release                                                  |
| ----------------------------------------------------------- | ---------------------------------------------------------- | ---------------- | --------------------------------------------------------------- |
| Video and audio (4 TAYA videos, channel TAYAGaukrodgerVEVO) | YouTube IFrame Player API                                  | OK               | OK if Y1–Y8 hold, after a new terms review and a privacy notice |
| Title (oEmbed)                                              | YouTube oEmbed                                             | OK               | OK, refreshed periodically                                      |
| Seeking and line replay                                     | IFrame API `seekTo`                                        | OK               | OK, same conditions                                             |
| Synced lyrics                                               | LRCLIB (no terms, no data licence; lyrics © their authors) | OK-personal-only | BLOCKED without a licensed provider or publisher permission     |
| Spanish translation of the lyrics                           | Claude (derivative work)                                   | OK-personal-only | NEEDS-PERMISSION from each publisher                            |
| Network access                                              | —                                                          | OK on localhost  | Auth required before any network access                         |

Conditions applied here:

- Y1 Player visible at all times, at least 200×200, nothing on top. Y2 No hidden or background playback. Y3 Nothing downloaded or stored from YouTube except the id and title. Y4 Player and ads untouched. Y5 No autoplay. Y6 `enablejsapi` (the IFrame API sets it) and `origin`. Y7 Under the player: «Video: «título» — canal · YouTube», linked to the video. Y8 Text-only page when the video is unavailable.
- L1–L2 Lyrics and translations only in the private database and gitignored files, with provenance; never in git, fixtures or screenshots. L3 Descriptive User-Agent, one request at a time. L4 Never served publicly. L5 Show «Letra sincronizada: LRCLIB (lrclib.net). Letra © sus autores y editores; uso personal de estudio.» and «Traducción de estudio generada automáticamente (no oficial).»

Blockers for a public release: licensed lyrics, permission for translations, auth and a privacy notice.

## Test map

| AC                 | Test                                                   | Status |
| ------------------ | ------------------------------------------------------ | ------ |
| AC1                | `tests/unit/songs.test.ts` (link parsing, LRC parsing) | pass   |
| AC2, AC3, AC4, AC6 | `tests/component/song-player.test.tsx`                 | pass   |
| AC5                | `tests/component/sidebar.test.tsx`                     | pass   |
| AC6                | `tests/unit/songs.test.ts` (`embedProblem`)            | pass   |
| AC2, AC3, AC4, AC5 | `tests/e2e/songs.spec.ts`                              | pass   |

## Handoff notes

- Four songs ingested and published to the local database (lines: One And Only 56, The Reminder 41, My Refuge 51, Come Into The Light/Touch The Sky (Live) 105; 13–33 KB each, about 79 KB in total).
- Spanish lines were written in this session by Claude (no API key yet), marked `method: llm`, `model: claude-opus-5-5`, `reviewed: false`, and pass `validateTranslation`. Repeated lines share one translation.
- Checked with the real YouTube player: all four videos play and the lyrics follow them **on `http://localhost:3000`**. On `http://127.0.0.1` YouTube refuses every embed (error 150), so the page tells the learner to open the app as localhost.
- Video length vs LRCLIB length: One And Only 303.5 s vs 307 s, My Refuge 258.3 s vs 263 s, the other two match within 1.6 s. If those two run early or late, the learner adjusts with «Ajustar letra» and the song keeps it. The video audio is never downloaded (Y3), so timing cannot be checked by machine.

## Decisions

- The attribution uses the title YouTube shows (oEmbed), stored as `video.title`; the page heading uses the LRCLIB track name.
- The offset is saved per song in the `songs` document; republishing keeps it (`$setOnInsert`).

## Review
`code-reviewer`, 2026-12-17: CHANGES_REQUESTED (1 major, 9 minor, 3 nits). All addressed in this branch:
- Major, Y7: the YouTube attribution moved directly under the player, inside the sticky section; the component test checks it there.
- Y8: when YouTube reports a problem the player box is hidden and the play and line buttons are disabled; the alert and the lyrics stay.
- Keyboard shortcuts do nothing until the player is ready.
- The offset stops at ±10 s (the most the server accepts) and its value is announced (`aria-live`).
- LRC lines that share a timestamp are joined, the last line keeps its length when LRCLIB reports a shorter song, and `LyricLine` refuses a line that ends before it starts.
- A chorus line is translated once and the Spanish is reused for every repeat (`repeatsOnce`, unit-tested).
- `findSong` projects only what the page shows; `songs` has a `title` index with the `en` collation used by `listSongs`.
- Integration test: re-publishing keeps the learner's offset; an unknown song is reported.
- The current line scrolls to just under the sticky player on a phone (measured, not a fixed margin); the e2e phone test checks it.
- `song-ingest` validates the LRCLIB number before fetching. `docs/architecture.md` points to the built `Song` schema instead of the ADR-0008 sketch.

Not covered by an automated test: `buildSong` in `scripts/content/cli.ts` (it uses the same `problemsOf` checks as chapters, which are tested). Checks after the fixes: typecheck OK, lint 0 errors, 194 tests pass, 10 e2e pass.
