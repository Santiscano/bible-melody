---
description: Draft a new user story from an idea (product-owner + learning-designer), then stop at Gate 1
argument-hint: <idea in any language>
---

Idea from the owner: $ARGUMENTS

1. Delegate to the `product-owner` subagent: create the story from this idea following `docs/stories/_template.md` and the `write-user-story` skill. Pass `CLAUDE.md`, `docs/vision.md`, `docs/stories/backlog.md`.
2. If the story touches cards, reviews, scheduling, Reader learning features or content difficulty (or the PO marked `needs: learning-designer`), delegate to `learning-designer` to refine the acceptance criteria.
3. Show the owner (in Spanish): story ID, title, user story, numbered ACs, out-of-scope, size, open questions.
4. **GATE 1** — ask: "¿Apruebas la historia S-XXX tal como está, o qué cambio?" Do not change status to `approved` until the owner explicitly approves.
