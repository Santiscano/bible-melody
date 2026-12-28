---
id: S-000
title: "Spike: validate Bible version, audio source, timings and licenses"
type: spike
status: done
size: M
epic: Foundations
depends_on: []
adrs: [ADR-0003, ADR-0004, ADR-0005]
needs: [licensing-guardian, learning-designer]
created_at: 2026-12-16
closed_at: 2026-12-28
---

# S-000 — Spike: content sources

## User story
As the owner, I want to know exactly which simple-English Bible version I can use with matching audio,
verse timings and a license compatible with private use now and a free public release later, so that the content pipeline is built on solid ground.

## Context
ADR-0003 proposes EasyEnglish Bible (EASY) with BSB and TTS as fallbacks. Facts must be verified before writing product code.

## Questions to answer (each = acceptance criterion)
AC1 — Version availability matrix
Given candidate versions EASY, BSB, ERV, plus any simple-English version found on YouVersion Platform or Bible Brain
When the spike is done
Then `docs/research/content-sources.md` contains a matrix: version × (text via YouVersion Platform API? text via Bible Brain? audio available? audio access path? verse timings? license/terms link? CEFR-level estimate)

AC2 — YouVersion Platform reality check
Given a registered YouVersion Platform app key
When a throwaway script in `spikes/s000/` lists English Bibles and fetches John 1 of the best candidate
Then the result (version ID, sample JSON, any errors such as 422 or 403 for licensed versions) is recorded

AC3 — Audio path
Given the best candidate version
When the audio source is investigated
Then the document states how to obtain John 1 audio of the *same* text (API, download, permission needed) and whether verse timings exist

AC4 — Level check
Given John 1:1–14 of each shortlisted version
When `learning-designer` reviews them
Then each gets an estimated CEFR level and a recommendation for an A1–A2 learner

AC5 — Licensing verdicts
Given the shortlisted sources
When `licensing-guardian` reviews them
Then each has **two** verdicts, private v1 and free public release (OK / OK-personal-only / NEEDS-PERMISSION / BLOCKED), with links, and drafted permission emails where needed

AC6 — Decision proposal
Given AC1–AC5
When the spike closes
Then ADR-0003 is updated with a recommended option and the owner is asked to accept it

## Out of scope
- Any product code, DB, or UI.
- Translation and alignment implementation (only note what each option implies for them).

## Time box
2 working sessions. If audio for the preferred version is blocked, recommend fallback C (BSB) or D (TTS) explicitly.

## Plan
Goal: pick one English source whose John 1 **text and audio match word for word**, with the least blocking licence, so S-001 to S-009 can ship John 1 end to end.

**Impacted areas:** `spikes/s000/` (throwaway), `docs/research/content-sources.md` (new), ADR-0003. Nothing under `src/`.
**Document model / contract changes:** none. **Storage impact:** 0 bytes in MongoDB; audio samples stay on local disk.

### Tasks
| # | Task | Owner | Depends on | AC | Done when |
|---|------|-------|-----------|----|-----------|
| T1 | Write and run the spike script (spec below) | `content-engineer` | — | AC2 | EASY, BSB and ERV each have a recorded version ID or "not available to our key"; John 1 fetched for every available one; HTTP statuses (incl. 422/403) recorded |
| T2 | Audio research: BSB sources (below), EASY (MissionAssist), ERV, Bible Brain public docs | `content-engineer` | — (parallel with T1) | AC3 | Each version has an access path, format, terms link and timings yes/no/unknown; BSB John 1 samples downloaded |
| T3 | Text/audio match check on John 1 for each downloadable candidate (method below) | `alignment-engineer` | T1, T2 | AC3 | Every word difference is listed, or "0 differences" with the method used |
| T4 | Level check of John 1:1–14 from `out/` files, never from memory | `learning-designer` | T1 | AC4 | CEFR estimate and A1–A2 recommendation per shortlisted version |
| T5 | Two licence verdicts per source (text, audio, derived Spanish, TTS use); permission email drafts | `licensing-guardian` | T2 for final audio verdicts | AC5 | `## Licensing` complete, with links |
| T6 | Write `docs/research/content-sources.md`: matrix + findings | `content-engineer` | T1–T5 | AC1 | No empty cells; unverified cells say `pending` and why |
| T7 | Update ADR-0003 with the recommended option; keep status `Proposed` | `architect` | T6 | AC6 | Owner asked to accept it |

Bible Brain: fill from public docs only; otherwise write `pending (key requested)`. This does not block closing the spike. Option B cannot be chosen until its key arrives and its John 1 is checked.

### Script spec: `spikes/s000/`
- `fetch-text.mjs`, plain Node ESM, built-in `fetch`, no new dependency (local Node 20 cannot run `.ts` directly).
  Run from the repo root: `node --env-file=.env.local spikes/s000/fetch-text.mjs`.
- `spikes/s000/.gitignore` containing `out/` is created **first**; confirm with `git check-ignore spikes/s000/out/x`. All scripture, audio and raw payloads go to `out/`.
- Base `https://api.youversion.com/v1`, header `X-YVP-App-Key` from `YOUVERSION_APP_KEY`. Exit with a clear message if unset; never log the key or request headers.
- Steps:
  1. `GET /bibles?language_ranges[]=en`, all pages, once as is and once with `all_available=true` (licensed to us vs merely existing).
  2. Same call without `language_ranges[]`, to record the expected 422.
  3. For EASY, BSB, ERV and other simple-English finds: `GET /bibles/{id}`; keep `copyright` / `promotional_content`.
  4. `GET /bibles/{id}/passages/JHN.1` as `format=text` and as `format=html&include_headings=false&include_notes=false`; note which one keeps verse boundaries, and any merged verses.
  5. `GET /bibles/{id}/passages/JHN.1.1-14` for T4.
  6. Print version, endpoint, status, byte count, verse count and rate-limit headers only. Sequential calls; stop on 429.
- Committed docs show JSON **shape** with `content` redacted: the repo will be public and EASY/ERV text is copyrighted.

### BSB audio sources to check (T2)
- `https://openbible.com/audio/`: directory index seen on 2026-12-17 with `hays/`, `souer/`, `gilbert/`, `david/`, `bsb_frederick_surrey/` and others. Contents **not yet opened**. Record file names, format, size, human or synthetic voice, and any timing files.
- Avoid `msb*` (a different text), `kjv*`, and `*_music` / `*_musical` (background music hurts alignment).
- `https://berean.bible/downloads.htm` states its download files are public domain, and links the current text (3rd printing) at `https://bereanbible.com/bsb.txt`. Confirm in `https://berean.bible/terms.htm` that **audio** is covered too. Also check `https://bereanbible.com/audio/`.
- Record for S-003: whether direct linking is allowed, HTTP Range and CORS headers.

### Match check (T3)
1. Diff John 1 in the YouVersion BSB against `bsb.txt`: printings may differ. Both text sources are candidates for S-002.
2. Transcribe the audio with a local whisper.cpp binary installed **outside the repo**, diff against the text, then re-listen to each difference (the recognizer makes errors too). If it cannot be installed, the owner listens to John 1 once while reading. Agents never claim a match without one of these.
3. Spoken chapter headings are allowed and noted. Any differing scripture word fails that narration/text pair; try the next narration or printing.

### Decision criteria for ADR-0003 options
Gates, all required; a failure removes the option from the MVP:
1. **Match:** 0 scripture word differences between text and audio in John 1.
2. **Private v1 licence:** text, audio and derived Spanish are each OK or OK-personal-only **now**, with no reply pending.
3. **Access:** text and audio obtainable through a permitted, documented path (no scraping of bible.com or apps).

Then rank: (a) level for A1–A2, (b) public-release verdict, (c) provider timings over forced alignment, (d) human voice over TTS.

Expected outcome, to be confirmed by evidence:
- **A (EASY)** passes only if audio access and the Spanish derivative are permitted now; accepting the portal licence covers neither by assumption.
- **If A fails or waits on MissionAssist:** start the MVP with **C (BSB)** and send the permission email in parallel. Content is keyed by `versionId`, so EASY can be added later; cards mined from BSB stay BSB.
- **D (TTS)** only if C has no matching narration, or T4 judges BSB unusable even with Spanish support and slower playback. Needs a licence that allows TTS of the text.
- **B** only once its key arrives and it beats the chosen option on level.

### Test strategy
Spike: no automated tests, no product code. AC1, AC3–AC6 → document inspection; AC2 → rerun the script and compare statuses with the research document. `code-reviewer` also checks that no key, copyrighted text or audio is staged.

### Risks & mitigations
| Risk | Mitigation |
|------|------------|
| EASY audio permission is slow or refused | Gate 2 forces fallback C; no waiting |
| BSB is too hard for A1–A2 | T4 states it plainly; Spanish mirror, stage 1 and slower speed help; EASY stays the target |
| Audio recorded from another BSB printing | T3 diff against both text sources |
| No verse timings anywhere | Forced alignment in S-003 (ADR-0005) |
| Copyrighted text or the key leaks into git | `out/` ignored first, redacted samples, review check |

**ADR needed?** No new one. ADR-0003 is updated by T7; only the owner accepts it. Audio hosting remains a separate ADR in S-003.
**Needs licensing review?** Yes (T5).

## Licensing
Reviewed by `licensing-guardian` on 2026-12-17. Not legal advice. All links were checked on 2026-12-17.
Private v1 = owner's machine, one user. Public release = free, non-commercial. Content never goes in the repo.
Evidence marks: **[P]** = publisher's own page read; **[S]** = secondary source only; **[U]** = unverified.

### Recommendation
Use **BSB text + Barry Hays audio, both downloaded from the Berean sites**. It is the only option reviewed that is OK for
both releases, including storage in MongoDB and an AI-generated Spanish mirror. Its English level is for AC4 to judge.
EASY stays blocked until MissionAssist answers (and YouVersion too, if its API is used).

### Verdicts

| # | Item | Terms (checked 2026-12-17) | What the terms say / conditions | Private v1 | Public release |
|---|------|----------------------------|----------------------------------|------------|----------------|
| 1a | YouVersion Platform API: fetch and show text verbatim, cached only for its `Cache-Control` lifetime | [Platform terms](https://platform.youversion.com/terms) **[U: page needs JavaScript, could not be read]**; [caching guide](https://developers.youversion.com/guides/caching.md) [P]; [attribution guide](https://developers.youversion.com/sdks/javascript/guides/copyright-and-attribution.md) [P] | Accept each version's license. Always show its attribution. Free, no ads or paywall [S]. Conditional on the owner confirming the terms and accepted license (see "Owner checks") | OK-personal-only | NEEDS-PERMISSION |
| 1b | YouVersion: store text permanently (MongoDB or raw JSON files) | [Caching guide](https://developers.youversion.com/guides/caching.md) [P] | "Don't download Bibles in bulk, and don't store Bible text permanently." Only the platform terms or an accepted license could say otherwise | BLOCKED | BLOCKED |
| 1c | YouVersion: AI output in an app that uses its tools | Platform terms, quoted in an [SIL forum post, 2026-06-01](https://community.scripture.software.sil.org/t/youversion-and-ai/7110) [S]; [summary of the 2026-08-17 version](https://github.com/asvirts/aenon/issues/3) [S] | The app "shall not use any AI Technology in a manner that generates output for or to Users without the prior written approval of YouVersion"; no AI training. The clause is about the **application**, so it may reach AI translations of text from other sources | NEEDS-PERMISSION | NEEDS-PERMISSION |
| 2 | EasyEnglish Bible text, stored by us | [MissionAssist copyright page](https://www.easyenglish.bible/copyright-and-licensing/) [P] | © MissionAssist. Up to 500 verses may be quoted, if not a complete book and not over 25% of the work. "Any other use, including publication on any electronic platform" needs advance written approval. A reader app made of EASY chapters does not fit the 25% limit | NEEDS-PERMISSION | NEEDS-PERMISSION |
| 3 | EasyEnglish audio | [Audio page](https://www.easyenglish.bible/?p=637) [P]; [bible.com John 1](https://www.bible.com/audio-bible/2079/JHN.1.EASY) [P]; [YouVersion Audio Bibles API](https://developers.youversion.com/api/audio-bibles) [P] | Whole Bible recorded; listening only, no download offered and no audio license stated. Do not extract files from the site, YouTube or bible.com. The YouVersion audio API may stream it, with timings, if our app is licensed for it [U] | NEEDS-PERMISSION | NEEDS-PERMISSION |
| 4 | Spanish translation derived from EASY | Same page as item 2 [P] | Translation is not mentioned, so it is not granted. If the text comes from YouVersion, 1c also applies | NEEDS-PERMISSION | NEEDS-PERMISSION |
| 5 | BSB text, from the Berean sites | [berean.bible/terms.htm](https://berean.bible/terms.htm), [licensing](https://berean.bible/licensing.htm) [P] | Public domain since 2023-04-30 (links to the CC0 1.0 deed). "All uses are freely permitted." Attribution optional. Altered text should not use the Berean name | OK | OK |
| 6 | BSB audio hosted on openbible.com | [berean.bible/terms.htm, "Clarification 12-1-26"](https://berean.bible/terms.htm) [P]; [file index](https://openbible.com/audio/) [P] | All files offered for download on the listed Berean sites, including audio, are public domain, and the notice "replaces any copyright notices on those files". Download and local storage allowed. See narrators below | OK | OK |
| 7 | Spanish translation derived from BSB | [berean.bible/terms.htm](https://berean.bible/terms.htm) [P] | Adaptation allowed. Do not present the Spanish as a "Berean" Bible. Keep YouVersion tools out of the app, or 1c may apply | OK | OK |
| 8a | Bible Brain text and audio (key pending) | [API license](https://www.faithcomesbyhearing.com/bible-brain/license), [terms](https://www.faithcomesbyhearing.com/bible-brain/terms-conditions) (both modified 2021-04-15) [P] | Free to end users; show copyright notices and pass on the terms. Offline use only for content served by the `/download` endpoint. Rights vary per fileset, and none has been checked | NEEDS-PERMISSION | NEEDS-PERMISSION |
| 8b | Spanish translation derived from Bible Brain content | [Terms, section 2](https://www.faithcomesbyhearing.com/bible-brain/terms-conditions) [P] | Users may not "modify, translate" DBP content except as the terms permit. Public domain text obtained elsewhere is not affected | NEEDS-PERMISSION | NEEDS-PERMISSION |
| 9a | World English Bible (WEB) text + Michael Paul Johnson audio | [Text](https://ebible.org/eng-web/copyright.htm), [audio](https://ebible.org/webaudio/mp3.htm) [P] | Both public domain. "World English Bible" is a trademark: do not use the name for changed text. Check that the recording matches the current text | OK | OK |
| 9b | WEB audio by Winfred Henson | [eBible page](https://ebible.org/eng-web/audio/) [P] | "You may download, copy, and listen to this recording ... freely." Redistribution is not stated | OK-personal-only | NEEDS-PERMISSION |
| 9c | WEB New Testament audio, LibriVox | [Recording](https://archive.org/details/web_new_testament_0811_librivox1) [S]; [LibriVox policy](https://librivox.org/pages/public-domain/) [P] | Recordings donated to the public domain; LibriVox asks users outside the USA to check local status. The WEB text is public domain too | OK | OK |
| 9d | Bible in Basic English (BBE) text | [eBible](https://ebible.org/find/show.php?id=engBBE) [P] | Public domain in the **USA**. Status elsewhere not established; the translator died in 1968, so it may still be protected in life+70 countries. No New Testament audio found, so it would need TTS | NEEDS-PERMISSION | NEEDS-PERMISSION |
| 9e | Open English Bible text | [Repository](https://github.com/openenglishbible/Open-English-Bible) [P] | CC0. No audio found, so it would need TTS | OK | OK |

ERV (listed in AC1) was not in this review's scope: treat it as NEEDS-PERMISSION until checked.

### BSB audio files for John 1
Base URL: `https://openbible.com/audio/`. The directories contain no license file; the permission is the terms page in item 6.

| Recording | John 1 file | Size | Notes |
|-----------|-------------|------|-------|
| Barry Hays (**recommended**) | `hays/BSB_43_Jhn_001_H.mp3` | 5.5 MB | Fetched. File tags: Barry Hays, 2025 |
| Souer | `souer/BSB_43_Jhn_001.mp3` | 5.6 MB | Fetched. Name known only from the folder |
| Gilbert | `gilbert/BSB_43_Jhn_001_G.mp3` | 9.3 MB | Fetched. Name known only from the folder |
| Frederick Surrey | `bsb_frederick_surrey/BSB_43_Jhn_001_FS.mp3` | 5.2 MB | Listed, not fetched |
| David, Sophia, Arabella | `david/..._D.mp3`, `sophia/..._S.mp3`, `arabella/..._A.mp3` | 8.4–8.7 MB | Listed, not fetched. Not known whether the voices are human or synthetic |

- Pattern for Hays: `BSB_{book 2 digits}_{Abbr}_{chapter 3 digits}_H.mp3` (confirmed for Gen 1, John 1 and John 3). Read other names from the index.
- Avoid the `*_music*` folders: the origin of the background music was not checked.
- Do not use `kjv*` or `msb*` folders for BSB: they are different texts.
- Save a dated copy of the terms page with the downloads as proof of the dedication.
- WEB alternative: `https://ebible.org/webaudio/John01.mp3` (5.3 MB, fetched).

### Attribution to render
Exact text. Show it in the Reader, next to or below the chapter, and on a credits page.

- **BSB text** (optional, we will show it):
  `The Holy Bible, Berean Standard Bible, BSB is produced in cooperation with Bible Hub, Discovery Bible, OpenBible.com, and the Berean Bible Translation Committee. This text of God's Word has been dedicated to the public domain.`
- **BSB audio** (our wording, optional): `Audio: Berean Standard Bible, narrated by Barry Hays. Public domain. Source: OpenBible.com.`
- **Spanish mirror of BSB** (our wording, always shown): `Traducción al español generada con IA a partir del texto en inglés que se muestra. No es una Biblia oficial ni una publicación de Berean Bible.`
- **EASY** (required, only once permitted):
  `Scripture quotations are from the EasyEnglish Bible Copyright © MissionAssist 2018, 2024 – UK Charitable Incorporated Organisation 1162807. Used by permission. All rights reserved.`
- **Any YouVersion text**: render the version's `copyright` field as returned by the API (or `promotional_content` if empty). Do not hardcode it.
- **WEB** (our wording, optional): `World English Bible (WEB). Public domain. Audio read by Michael Paul Johnson. Source: eBible.org.`

### Conflicts with current docs
1. **ADR-0003** says YouVersion has no audio endpoint. It now documents one, with a `has_timings` flag and verse `start_ms`/`end_ms`.
2. **`youversion-content` skill**, steps 2 and 5, save raw JSON and upsert passages. Item 1b forbids this for YouVersion text.
3. **ADR-0004** calls a derivative of a copyrighted text "acceptable for private personal use only". No source reviewed supports that for EASY.

### Owner checks (need a signed-in browser)
- Read <https://platform.youversion.com/terms>: the sections on AI, storage, derivative works and non-commercial use.
- Read the accepted EASY license: in the portal, or the `html` field of `GET /v1/licenses?bible_id=2079`. Record what it says on storage, translation and audio.
- In the spike, if item 1a is confirmed: check `GET /v1/audio-bibles?bible_id=2079` for John coverage and `has_timings`.

### Permission emails (drafts; the owner decides whether to send them)

**1. MissionAssist, private use** — to `ask@easyenglish.bible`

> Subject: Permission request: private English study with the EasyEnglish Bible
>
> Dear MissionAssist team,
>
> I am learning English and building a private, free study tool with the EasyEnglish Bible. I am its only user, and it runs on my own computer. May I have your written permission to:
>
> 1. store the EasyEnglish text on my computer and in a private database, starting with the Gospel of John;
> 2. obtain and store the matching audio. Could you tell me which files I may use, and how to get them?
> 3. create a Spanish translation of your exact text with AI assistance, as a private study aid, clearly labelled as unofficial;
> 4. split the audio by verse so that text and sound play together.
>
> I will show your copyright notice, will not sell or share the content, and will delete it if you ask. If any conditions apply, or if the audio rights belong to someone else, please let me know.
>
> Thank you for your work,
> [Name]

**2. MissionAssist, public release** — send later, or together with the first

> Subject: Permission request: EasyEnglish Bible in a free public learning app
>
> Dear MissionAssist team,
>
> I plan to release a free, non-commercial web app that helps Spanish speakers learn English through the Bible. It will have no advertising or paid features. The code will be open source, but your text and audio would not be included in the code repository. May I have your written permission to:
>
> 1. display the EasyEnglish text in the app and store it in the app's database;
> 2. stream the matching audio, synchronised by verse, from our own hosting or from a source you prefer;
> 3. display a Spanish translation of your exact text, made with AI assistance and labelled as unofficial.
>
> I will show your copyright notice wherever the text appears. I am happy to send a preview, follow your review process, and remove the content if you ask. Please tell me about any limits, fees or required wording.
>
> Kind regards,
> [Name]

**3. YouVersion, only if its API is used** — through <https://platform.youversion.com/support>

> Subject: Written approval request: AI-assisted translation and text storage
>
> Hello,
>
> I am building a free, non-commercial app for learning English with the Bible. It is private now, with a public release planned. May I have your written approval to show users an AI-assisted Spanish translation beside the licensed English text, labelled as unofficial? Also, may the app store chapter text in its database beyond the Cache-Control lifetime? If the publisher must approve either use as well, please let me know.
>
> Thank you,
> [Name]

Bible Brain: no request drafted. Wait for the key, then check the rights of the specific fileset.

## Handoffs
### orchestrator — 2026-12-17
- Gate 2 delegated by the owner. T1–T3 and T6–T7 were run by the orchestrator instead of their owner agents.
- Results: `docs/research/content-sources.md`, `docs/research/level-check.md`, ADR-0003.
- Open: nobody has listened to the chapter; Bible Brain key pending; ADR-0003 needs the owner's confirmation.

## Review
