---
name: write-user-story
description: Format and quality checklist for writing a story file in docs/stories with Given/When/Then acceptance criteria. Use when creating, splitting or editing stories.
---

# Writing a user story

## File
`docs/stories/S-XXX-kebab-slug.md`, copied from `docs/stories/_template.md`.

## Quality checklist (INVEST + testability)
- [ ] **Independent** — can ship without unfinished stories (dependencies listed explicitly).
- [ ] **Valuable** — the owner can hear/see/do something new at the end.
- [ ] **Small** — size S/M/L; split if larger. Split by: one chapter first, happy path first, one stage first.
- [ ] **Testable** — every AC is observable behavior with concrete data (e.g., "John 1:1", "rating Good").
- [ ] At least one edge/negative AC.
- [ ] Out-of-scope section names the tempting extras.
- [ ] No implementation details (no table names, no libraries) unless they are constraints from an ADR.

## AC style
```
AC1 — Highlight follows audio
Given chapter JHN.1 of version EASY is loaded with verse timings
When audio playback reaches the start time of verse 3
Then verse 3 is highlighted in English and its Spanish translation is shown
And the previous highlight is removed within 200 ms
```

## Good examples of slicing for this product
- "Play John 1 with verse highlight (EN only)" → then "Add ES line" → then "Repeat-verse loop".
- "Review session stage 1 only" → then "Stage promotion rules" → then "Stage 3 audio-only UI".
