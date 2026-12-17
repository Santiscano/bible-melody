---
name: srs-stage-ladder
description: Canonical rules for spaced repetition in this app (FSRS + 3-stage fading ladder audio+EN+ES → audio+EN → audio only), including grade semantics, promotion/demotion, daily queue and test tables. Use for any work on cards, reviews, scheduler or review UI.
---

# SRS + Stage Ladder

Source of truth: `docs/learning-method.md` and ADR-0007. If they disagree with this skill, the docs win; update this skill.

## Model
- One card per sentence (verse / verse segment / lyric line).
- `card_state`: `stage (1|2|3)`, FSRS state (stability, difficulty, due_at, reps, lapses, last_review), `consecutive_again`, `last_ratings` (last 3).
- Ratings: 1 Again, 2 Hard, 3 Good, 4 Easy. `hint_used=true` caps rating at 2.

## Config keys (`app_config`, with defaults)
| key | default |
|-----|---------|
| `ladder.promote_1_to_2.min_stability_days` | 7 |
| `ladder.promote_2_to_3.min_stability_days` | 21 |
| `ladder.promote.required_recent_good` | 2 |
| `ladder.demote.consecutive_again` | 2 |
| `ladder.mastered.min_stability_days` | 60 |
| `queue.new_per_day` | 10 |
| `queue.max_reviews_per_day` | 100 |
| `fsrs.desired_retention` | 0.9 |

## Algorithm per review (pure function)
```
review(state, rating, hint_used, now, cfg):
  r = min(rating, 2) if hint_used else rating
  fsrs_state' = fsrs.review(state.fsrs, r, now, cfg.desired_retention)
  last_ratings' = (state.last_ratings + [r])[-3:]
  consecutive_again' = state.consecutive_again + 1 if r == 1 else 0
  stage' = state.stage
  if consecutive_again' >= cfg.demote.consecutive_again and stage > 1:
      stage' = stage - 1; consecutive_again' = 0
  elif stage < 3 and last N ratings all >= 3 and fsrs_state'.stability >= threshold(stage):
      stage' = stage + 1
  mastered = stage' == 3 and fsrs_state'.stability >= cfg.mastered.min_stability_days
  return new state + review_log(stage_at_review=state.stage, rating=r, hint_used)
```
Promotion and demotion never happen in the same review.

## Queue
Due reviews ordered by stage desc (3,2,1) then due_at asc; then new cards (FIFO by mining time) up to limits.

## Card presentation by stage
| Stage | Front | Reveal |
|-------|-------|--------|
| 1 | audio autoplay + EN + ES | phrase pairs highlight |
| 2 | audio autoplay + EN | ES (peeking before grading = hint) |
| 3 | audio autoplay only | EN + ES |

## Test table (must exist as parametrized tests)
| # | stage | last_ratings | new rating | hint | stability' | expected stage' |
|---|-------|--------------|-----------|------|-----------|-----------------|
| 1 | 1 | [3] | 3 | no | 8 | 2 |
| 2 | 1 | [3] | 3 | no | 5 | 1 |
| 3 | 1 | [2] | 3 | no | 9 | 1 (needs 2 recent goods) |
| 4 | 2 | [3] | 4 | yes | 25 | 2 (hint caps to Hard) |
| 5 | 2 | [1] | 1 | no | any | 1 (two consecutive Again) |
| 6 | 1 | [1] | 1 | no | any | 1 (can't go below 1) |
| 7 | 3 | [3] | 3 | no | 61 | 3, mastered=true |
