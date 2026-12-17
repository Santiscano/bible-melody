# Glossary

| Term | Meaning |
|------|---------|
| **Version** | A specific Bible translation (e.g., EasyEnglish Bible `EASY`, Berean Standard Bible `BSB`). |
| **Source** | The provider we fetch from (YouVersion Platform, Bible Brain, publisher site, LRCLIB). |
| **Provenance** | Metadata stored with every content item: `source`, `version`, `license`, `url`, `fetched_at`. |
| **Verse ref** | Internal ID in OSIS-like form: `JHN.3.16`. Chapter ref: `JHN.3`. |
| **Passage** | The English text of one verse in one version. |
| **Mirror translation** | The Spanish translation of *that exact* English passage (not another Spanish Bible). |
| **Phrase pairs** | Optional EN↔ES chunk alignment inside a verse, for highlighting. |
| **Audio asset** | One audio file per chapter (or per song), with narrator and provenance. |
| **Verse timing** | `start_ms`/`end_ms` of a verse inside its chapter audio, plus `method` and `confidence`. |
| **Forced alignment** | Computing timings by aligning known text to audio (e.g., whisper.cpp word timestamps + text matching). |
| **Lyric line** | One line of synced lyrics for a song, with `start_ms`/`end_ms`. |
| **Card** | A learnable unit (verse, verse segment, or lyric line) in the user's deck. |
| **Stage** | Fading-ladder level of a card: 1 = audio+EN+ES, 2 = audio+EN, 3 = audio only. |
| **FSRS** | Free Spaced Repetition Scheduler; tracks stability, difficulty, due date per card. |
| **Mining** | Adding a verse/line from the Reader or song player to the deck. |
| **Story** | A unit of work in `docs/stories/S-XXX-*.md` with acceptance criteria. |
| **Spike** | A time-boxed research story whose output is knowledge + an ADR, not product code. |
| **Gate** | A point in the ADD workflow where the human owner must approve. |
| **Handoff note** | A short section an agent appends to a story file when it finishes its part. |
