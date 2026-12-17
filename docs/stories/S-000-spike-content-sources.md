---
id: S-000
title: "Spike: validate Bible version, audio source, timings and licenses"
type: spike
status: approved
size: M
epic: Foundations
depends_on: []
adrs: [ADR-0003, ADR-0004, ADR-0005]
needs: [licensing-guardian, learning-designer]
created_at: 2026-12-16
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
(architect — to be written by /plan-story S-000)

## Licensing
(licensing-guardian)

## Handoffs

## Review
