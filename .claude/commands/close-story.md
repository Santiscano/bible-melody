---
description: Close a merged story, record follow-ups and update the backlog
argument-hint: S-XXX
---

Story: $ARGUMENTS

1. Confirm the PR is merged (`gh pr view --json state,mergedAt`). If not, stop.
2. Set status `done`, add `closed_at` date.
3. Collect follow-ups from handoff notes, review `minor/nit` findings and QA notes. For each meaningful one, ask `product-owner` to create a `draft` story.
4. Update `docs/stories/backlog.md` (move story to Done, add new drafts).
5. If any agent repeatedly made the same mistake during this story, propose a concrete edit to that agent's `.md` or the related skill and ask the owner to approve it.
6. Summarize in Spanish: what shipped, follow-ups created, suggested next story.
