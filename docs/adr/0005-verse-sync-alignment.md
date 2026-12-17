# ADR-0005: Verse-level audio ↔ text synchronization

- **Status:** Proposed — applied in v1 under the owner's delegated approval (2026-12-17); awaiting explicit confirmation
- **Date:** 2026-12-16
- **Deciders:** Owner, proposed by `alignment-engineer`

## Context
The Reader highlights the current verse while chapter audio plays; review cards play a single verse clip.
We need `start_ms`/`end_ms` per verse with high reliability. Word-level is out of scope for MVP.

## Options considered
- **A — Provider verse timings** (e.g., Bible Brain "verse timing" for filesets that have it). Exact, free, but only for some versions.
- **B — Forced alignment** of known text to audio run locally from Node scripts (whisper.cpp CLI or Transformers.js Whisper with word timestamps, then matched to the known text). Works for any version; needs GPU or patience on CPU; may stumble on spoken headings ("John chapter 1") and verse numbers.
- **C — Manual tapping tool** (owner taps at verse starts while listening). Accurate but slow; good as a correction tool.

## Decision (proposed)
Strategy chain per chapter: **A if available → else B → C as correction UI.**
- Store `method` (`provider|forced|manual`) and `confidence` (0–1).
- Forced alignment normalizes text (numbers, punctuation), prepends expected spoken intro if the narrator reads headings, and aligns at word level, then derives verse boundaries.
- Word times are only a first estimate (often 90–390 ms late): verse limits move to the real silence in the recording (S-019).
- Add 150 ms padding at clip start and 250 ms at end when playing a single verse, always stopping 80 ms before the next verse.
- Flag verses with confidence < 0.8 or duration anomalies (< 1 s or > 3× median per-word rate) in the pipeline report.
- Correction UI (later story): nudge start/end ±100 ms in the Reader; saves `method=manual`.

## Consequences
- Pipeline needs ffmpeg and whisper.cpp (native binaries invoked from Node via `child_process`) on the owner's machine; heavy models run offline/locally, never in the deployed app.
- Same machinery supports verse segments later (sub-verse timings).

## Verification
John 1: ≥ 95% of verse boundaries within ±300 ms of manual ground truth on a 10-verse sample.
