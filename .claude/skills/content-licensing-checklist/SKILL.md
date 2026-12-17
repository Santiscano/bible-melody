---
name: content-licensing-checklist
description: Checklist and verdict format for reviewing licenses and terms of Bible text, Bible audio, derived translations, song lyrics, YouTube embeds and third-party APIs in this private, free, personal app. Use when a story adds or changes any content source or attribution.
---

# Content licensing checklist

Context: free, private, single-user, non-commercial app. Re-evaluate everything before any public or multi-user release.

## Per source, answer with links
1. Who owns the content (publisher / narrator / label)?
2. What do the terms allow: display? caching/storing? how long? offline? derivative works (translation)?
3. Attribution: exact required text and placement.
4. API terms: keys, rate limits, non-commercial clause, prohibited uses.
5. Access: does the app need to be behind auth to stay within terms?

## Known starting points (verify each time, record date)
- **YouVersion Platform**: free for non-commercial use; per-version publisher licenses apply; app key required. Check platform terms for caching and attribution.
- **Bible Brain (FCBH)**: API key required; per-fileset licenses; check permitted storage of audio.
- **EasyEnglish Bible (MissionAssist)**: copyrighted; ask permission for audio access and for producing a Spanish derivative for personal study.
- **BSB**: text and audio narration dedicated to the public domain (verify current statement).
- **LRCLIB**: crowd-sourced lyrics, free API; lyrics remain copyrighted by rights holders → private storage only.
- **YouTube IFrame API**: embed only, visible player, no download/extraction.
- **LLM/MT providers**: check data-use terms for submitted text.

## Verdict format (in story `## Licensing`)
| Item | Source | Terms link (checked YYYY-MM-DD) | Allowed? | Conditions | Verdict |
Verdicts: `OK` · `OK-personal-only` · `NEEDS-PERMISSION` · `BLOCKED`.

## Permission request template (English)
Subject: Permission request — personal English-learning use of <work>
Body: who you are; purpose (private, free, single-user study tool, not distributed); exactly what is used (text/audio/derived Spanish translation); storage; attribution you will show; offer to stop on request.
