---
name: verse-audio-alignment
description: Procedure to obtain verse-level start/end timings for chapter audio — provider timings first, then local forced alignment driven from TypeScript (whisper.cpp or Transformers.js word timestamps matched to the known text), then manual correction — with confidence scoring and QA report. Use for any timing, clip or sync-quality work.
---

# Verse ↔ audio alignment (TypeScript, no Python)

Source of truth: ADR-0005 and ADR-0008.

## 1. Provider timings
If the audio provider exposes verse timings (e.g., Bible Brain verse timing for some filesets), use them. `timingMethod="provider"`, confidence 1.0 unless sanity checks fail.

## 2. Local forced alignment (owner's machine only)
Inputs: chapter audio, ordered list of `{ref, textEn}` from MongoDB.
1. Convert audio to 16 kHz mono WAV with ffmpeg (spawned from Node).
2. Get word timestamps:
   - **whisper.cpp** CLI (`-ml 1` / word-level JSON output) with a pinned English model, or
   - **Transformers.js** Whisper pipeline with `return_timestamps: "word"`.
3. Match recognized words to the known verse text with a word-level sequence alignment (Needleman–Wunsch / Levenshtein on normalized tokens). Unmatched known words inherit interpolated times between matched neighbors.
4. Verse `startMs` = first word start, `endMs` = last word end. Then move both to the silence between verses (`snapToSilence`): word times are often 90–390 ms late.
5. Confidence = share of the verse's words matched exactly × mean recognizer probability (when available).
6. Expected extra narration (book/chapter headings) is modeled as an optional prefix so it doesn't shift verse 1.
7. Sanity checks: monotonic, non-overlapping, gaps < 3 s, 1.0–4.5 words/s. Failures cap confidence at 0.5.

## 3. Manual correction
Correction UI (later story) saves `timingMethod="manual"`, confidence 1.0.

## Playback padding
Single-verse clip: start − 150 ms, end + 250 ms, never before the previous verse ends, and at least 80 ms before the next one starts.

## Report (`scripts/content/reports/align/<CHAPTER>.md`)
Coverage %, low-confidence verses, anomalies, tool + model versions, 10-verse manual sample (expected vs measured).

## Tests
- Unit (Vitest): token normalization, sequence matching, word→verse mapping, sanity checks, padding clamp — with fixtures.
- Live (`*.live.test.ts`, excluded from CI): real whisper.cpp run on a ≤ 30 s fixture clip.
