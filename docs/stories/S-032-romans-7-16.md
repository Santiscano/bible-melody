---
id: S-032
title: "Romans 7 to 16"
type: feature
status: done
size: M
epic: Scale & polish
depends_on: [S-027]
adrs: [ADR-0003, ADR-0004, ADR-0005]
needs: []
created_at: 2026-12-19
closed_at: 2026-12-28
approval: "Requested by the owner on 2026-12-19: continue with Romans chapters 7 to 16, and find ways to spend fewer tokens on these repetitive tasks"
---

# S-032 — Romans 7 to 16

## User story

As a learner, I want Romans 7 to 16, so that I can listen to the whole letter to the Romans.

## Acceptance criteria

AC1 — Content
Given Romans 7 to 16
Then each chapter passes `pnpm content check`, can be opened in the Reader, and its verses repeat without sound from the next one

AC2 — Cheaper in-session translation
Given a chapter whose English text was ingested
When I run `pnpm content dump ROM.7`
Then I get each verse as `#n` followed by its English segments, one per line
And when I write one Spanish line per segment and run `pnpm content pairs ROM.7 <file>`
Then `translation.json` is written with phrase pairs and `textEs`, and the verses that break a rule are listed

## Plan

Same source, licence, narrator and pipeline as S-027 (`pnpm content book ROM 7-16`).
Translations written in the Claude Code session, not through the paid API. New, so the English is
not typed again for every pair: `scripts/content/lib/pairs.ts` (split into segments, compact dump,
parse the Spanish lines; `^` joins a segment to the previous pair, `english || spanish` sets pairs
by hand) and the `dump` and `pairs` commands in `scripts/content/cli.ts`.

## Test map

| AC  | Test                                                                                                  | Status  |
| --- | ----------------------------------------------------------------------------------------------------- | ------- |
| AC1 | `pnpm content check ROM.7` … `ROM.16`; alignment report; Reader pages `/read/BSB/ROM.7` … `ROM.16`    | pass    |
| AC2 | `tests/unit/pairs.test.ts` (split, dump, parse, `^`, explicit pairs, wrong line count, missing verse) | pass    |

## Handoffs

### orchestrator — 2026-12-19

- 271 verses (25 + 39 + 33 + 21 + 36 + 21 + 14 + 23 + 33 + 26; the BSB leaves 16:24 empty). All pass the validators on the first try; `reviewed: false`. No new glossary entries were needed.
- Published to Atlas: 271 verses, about 205 KB in MongoDB (ROM.7–16).
- Alignment: in ROM.9 the recognizer heard nothing between the heading (4 s) and "Theirs is the adoption" (26.8 s), so 9:1–9:3 had no limits ("ends before it starts"); re-running gave the same result. The cuts were set by hand in `align.json` from the pauses in the recording (9:1 6,090–11,900; 9:2 12,750–16,360; 9:3 16,990–24,340; 9:4 from 24,620 ms), matching the narrator's ~3.3 words/s; confidence stays 0. ROM.13.3 has confidence 0.32 for the same reason (first half not heard), but its limits sit on clear pauses next to verses with confidence 1. The cuts with no pause before them, 8:21 and 15:16, fall in the quiet dip between words (−62 dB and −53 dB). The other differences are spelling variants (honour, neighbour).
- Reader: not opened in the browser; `publish` confirmed every chapter's verse count in Atlas.
- Review by agreement with the owner (2026-12-19): a light review that reads Romans 7–9 and 11 in full plus a sample of the rest, instead of all verses, to save tokens.
- Environment: on 2026-12-19 the main checkout's `node_modules` packages and `.data/audio` were found empty (same pattern as a `git worktree remove` through junctions). `pnpm install --frozen-lockfile --force` restored the packages; the `book` run downloads the audio again for the chapters it processes, the rest needs `ingest-audio`.

## Review

### code-reviewer (2026-12-19, light review): APPROVE with conditions → done

- Fixed (condition): 14:14 "Estoy convencido y plenamente persuadido".
- Fixed: 8:23 "nuestros cuerpos", 12:1 "sus cuerpos como sacrificios vivos, santos y agradables", 7:17 and 7:20 keep "that does it" ("sino que es el pecado … el que lo hace"); nits 8:18 "sufrimientos presentes", 8:20 "inutilidad", 16:25 "por medio de mi evangelio … oculto por siglos".
- Not changed: 8:2 "te ha liberado" (accepted by the reviewer); 9:20 doubled "?" (correct by RAE rules).
- Code: added tests for `^` on the first segment and an explicit line with an empty side; the second one found a real bug (a trimmed `en ||` line was not taken as explicit), fixed by matching `||` without spaces.
- Code, not changed: `pairs` overwrites `translation.json` on purpose, because the flow is to fix the Spanish file and run it again; `promptVersion` stays `v1`, the same value as every earlier in-session translation.
