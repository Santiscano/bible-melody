# ADR-0007: Spaced repetition with FSRS + 3-stage fading ladder

- **Status:** Proposed — applied in v1 under the owner's delegated approval (2026-12-17); awaiting explicit confirmation
- **Date:** 2026-12-16
- **Deciders:** Owner, proposed by `learning-designer` + `architect`

## Context
Owner's learning strategy: repeat verses with decreasing support — audio+EN+ES → audio+EN → audio only —
scheduled by spaced repetition (Anki-like). See `docs/learning-method.md`.

## Options considered
- **A — SM-2 (classic Anki).** Simple; less accurate.
- **B — FSRS** (modern Anki default; open-source `py-fsrs` / `ts-fsrs`). Better retention per review.
- Ladder modeling:
  - **L1 — Stage as a separate card per stage** (3 cards per verse). Triples reviews; stages compete.
  - **L2 — One card, stage as presentation state with promotion/demotion rules.** Simple; FSRS state shared across stages.

## Decision (proposed)
**FSRS (server-side `ts-fsrs`) + L2.**
- Promotion/demotion thresholds per `docs/learning-method.md`, stored in `app_config`.
- Grade semantics are stage-specific (defined in learning-method).
- Hint use caps rating at Hard.
- Keep FSRS state on promotion; log `stage_at_review` in every review so we can later analyze whether a stage change should reset/shorten intervals.

## Consequences
- Scheduling logic lives in one pure TypeScript module (`src/server/domain/scheduler.ts`) with exhaustive unit tests (table-driven).
- If data shows many lapses right after promotion, a follow-up ADR may shorten the interval on promotion (e.g., cap next due to 1–2 days).

## Verification
Unit tests cover every transition; after 4 weeks of use, lapse rate in the first review after promotion < 25%.
