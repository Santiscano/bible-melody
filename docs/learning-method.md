# Learning Method

Owner of this document: `learning-designer` agent. Changes require owner approval.

## Methodology
The app follows **Natural Acquisition / Usage-Based Learning**: the learner acquires English
through repeated exposure to meaningful, comprehensible input and by using whole sentences in
context. There is **no explicit grammar teaching** (no rules, conjugation tables or isolated word
lists). Every principle, card design and feature below is an application of this methodology.

## Principles
The owner wants to learn the way many polyglots describe it: **sentences in context, lots of
listening, high repetition**, not isolated vocabulary lists. (The owner cited the YouTuber
Kale Anders as inspiration; this document encodes the method as the owner described it, not a
claim about that creator's exact system.)

1. **Sentence-first.** The card is a whole verse or lyric line. Words are learned inside it.
2. **Comprehensible input.** Simple English (A1–A2 level text) + a faithful Spanish mirror makes every sentence understandable.
3. **Audio-first.** Every card starts by playing audio. Reading supports listening, never replaces it.
4. **Fading scaffolds.** Support is removed step by step until the sentence is understood by ear alone.
5. **Spaced repetition.** Reviews are scheduled by FSRS so effort goes where memory is weakest.
6. **Repetition and shadowing.** The learner is encouraged to repeat the sentence aloud (shadowing) after listening.
7. **Meaningful content.** Scripture and worship songs the learner already cares about increase motivation.

## Card types
| Type | Source | Audio |
|------|--------|-------|
| `verse` | One verse (or a verse segment if > ~30 words, see "Long verses") | Bible audio clip `[start_ms, end_ms]` |
| `lyric` | One synced lyric line (or merged short lines) | YouTube segment `[start_ms, end_ms]` via IFrame seek |

## The 3-stage fading ladder
Every card has `stage ∈ {1,2,3}` in addition to its FSRS memory state.

| Stage | Front of card (shown while audio plays) | Back (after reveal) |
|-------|------------------------------------------|---------------------|
| 1 — Supported | Audio + EN text + ES text | Replay, optional phrase pairs |
| 2 — English only | Audio + EN text | ES translation |
| 3 — Ear only | Audio only | EN text + ES text |

### Review flow (one card)
1. Audio plays automatically (once; replay button unlimited).
2. Learner may shadow (repeat aloud). Optional "repeat ×3" button loops the clip.
3. Learner taps **Reveal** (stages 2–3) and checks understanding.
4. Learner self-grades: **Again / Hard / Good / Easy** (FSRS ratings 1–4).
   - Stage 3 meaning of Good: "I understood the whole sentence by ear before revealing."
   - Stage 2 meaning of Good: "I understood the English text while listening, without needing Spanish."
5. Using an in-card hint (e.g., peeking at ES during stage 2) caps the grade at **Hard**.

### Promotion & demotion rules (initial values — tunable config, not hard-coded)
- **Promote 1 → 2** when: FSRS stability ≥ `7` days **and** the last `2` reviews were Good/Easy.
- **Promote 2 → 3** when: FSRS stability ≥ `21` days **and** the last `2` reviews were Good/Easy.
- **Demote one stage** when: `2` consecutive **Again** at the current stage.
- **Mastered** when: stage 3 and stability ≥ `60` days.
- On promotion the FSRS state is **kept** (memory of the sentence persists); the stage only changes presentation.
  This is a deliberate design choice to validate in practice; see ADR-0007.

### Daily session
- New cards/day default `10`; max reviews/day default `100` (configurable).
- Order: due reviews first (stage 3 → 1, so the hardest listening comes while fresh), then new cards.
- Session can be played in "listening drill" mode: auto-advance, no grading, just audio + current stage view (for commute).

## Input mode (Reader)
- The Reader is where sentences are **understood first** before being mined.
- Recommended loop per chapter: (1) listen with EN+ES, (2) listen with EN only, (3) listen with audio only, (4) mine the verses you want to own.

## Long verses
A1–A2 learners struggle with long sentences. If a verse has > ~30 words or > ~12 s of audio,
the pipeline may split it into **segments** at clause boundaries (requires sub-verse timings from
alignment). MVP: whole verse only; segments are a later story.

## Songs specifics
- Lyric lines shorter than ~4 words may be merged with the next line into one card.
- Repeated chorus lines produce **one** card (deduplicated by normalized text).

## What we will measure
- Retention per stage (FSRS retrievability at review time).
- Time-to-stage-3 per card.
- Lapses after promotion (signal that thresholds are too aggressive).
