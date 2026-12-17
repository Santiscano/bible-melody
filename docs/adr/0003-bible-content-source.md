# ADR-0003: English Bible version and audio source

- **Status:** Proposed — pending spike S-000
- **Date:** 2026-12-16
- **Deciders:** Owner, proposed by `architect` + `licensing-guardian`

## Context
Requirements:
1. English simple enough for an A1–A2 learner.
2. Audio narrating **exactly the same text**.
3. Verse-level timings available or computable.
4. Licensing compatible with free personal (non-commercial) use.

Known facts at time of writing (to be verified in S-000):
- YouVersion Platform offers a free REST API + SDKs for licensed Bible text, free for non-commercial use. Its documented Bible client covers versions, books, chapters, verses, passages and verse of the day — **no audio endpoint is documented**.
- The **EasyEnglish Bible (EASY)**, by MissionAssist, is written specifically in simple English, is listed on YouVersion, and MissionAssist states the whole Bible now has audio. Text is copyrighted by MissionAssist.
- **Bible Brain** (Faith Comes By Hearing) provides text + audio filesets and, for many filesets, **verse timing** data. Which English versions it carries must be checked.
- **Berean Standard Bible (BSB)** text and audio narration are public domain, but the language level is higher than A1–A2.

## Options considered
### A — EasyEnglish Bible (text via YouVersion Platform API, audio from MissionAssist/YouVersion)
- Pros: best fit for A1–A2; full audio exists.
- Cons: audio not exposed via YouVersion Platform API → needs a permitted access path (ask MissionAssist); no verse timings → forced alignment required; copyrighted text.
### B — A version on Bible Brain with text + audio + verse timings
- Pros: one provider, timings included, documented API.
- Cons: simple-English versions may not be available; level may be too high.
### C — BSB (public domain text + audio)
- Pros: zero licensing friction; downloadable audio.
- Cons: B1+ language level; no timings → forced alignment.
### D — Simple-English text + generated TTS audio
- Pros: guarantees audio == text; exact timings from TTS word boundaries.
- Cons: synthetic voice; TTS cost; still needs a licensed simple text.

## Proposed decision (to confirm after S-000)
**Option A for the MVP**, with C as the licensing-safe fallback and D as a fallback if EASY audio access is not possible.
Text through the YouVersion Platform API (if EASY is available to Platform apps) or directly from the publisher with permission; audio with written permission from MissionAssist for personal use; verse timings via forced alignment (ADR-0005).

## Consequences
- S-000 must produce: availability matrix (version × text × audio × timings × license), permission status, and one sample chapter.
- Attribution text for EASY must appear in the UI.

## Verification
John 1 in the chosen version renders with audio and timings in S-003/S-005.
