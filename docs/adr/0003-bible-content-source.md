# ADR-0003: English Bible version and audio source

- **Status:** Proposed — option C adopted for v1 under the owner's delegated approval (2026-12-17); awaiting the owner's explicit confirmation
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

## Findings from S-000 (2026-12-17)
Evidence: `docs/research/content-sources.md` and the Licensing section of S-000.
- EASY returns 403 for our key and has no YouVersion audio. Text, audio and a Spanish derivative need MissionAssist's permission.
- YouVersion does document an audio endpoint, but its text may not be stored permanently, and its AI clause may
  restrict showing AI translations. The product therefore does not use YouVersion.
- BSB text and audio are public domain, downloadable and storable, for private and public use.
- The "david" BSB recording matches the text of John 1 word for word; "hays" differs in one word (v34).

## Decision
**Option C (BSB) for v1.** Text from `bereanbible.com/bsb.txt`; audio from `openbible.com/audio/david/`;
verse timings by local forced alignment (ADR-0005).
EASY (option A) remains the goal for an easier text and can be added as another version once permission is granted.

## Consequences
- The text is harder than A1–A2, so support comes from the Spanish mirror, slower playback and the stage ladder.
- Any new recording must pass the word-by-word match before use.
- Attribution for BSB, the recording and the AI-generated Spanish appears in the Reader.

## Verification
John 1 renders with audio and timings in S-003/S-005.
