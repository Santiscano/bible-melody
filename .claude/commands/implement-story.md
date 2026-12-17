---
description: Implement a plan-approved story — tests first (qa-engineer), then the assigned agents in dependency order
argument-hint: S-XXX
---

Story: $ARGUMENTS

1. Verify status `plan-approved`. Create/checkout branch `story/$ARGUMENTS-<slug>` from `main`. Set status `in-progress`.
2. Delegate to `qa-engineer`: write failing tests for every AC per the Plan's test strategy and add the `## Test map`. Confirm they fail for the right reason.
3. Execute Plan tasks in dependency order, delegating each to its owner agent
   (`content-engineer`, `alignment-engineer`, `translation-engineer`, `backend-dev`, `frontend-dev`).
   Run independent tasks in parallel when the Plan marks them so. Always pass: story path, task number, relevant ADRs and skills.
4. After each agent finishes, verify its handoff note exists and the tests for its area pass. If an agent reports a blocker or a needed contract/plan change, stop and ask the owner.
5. When all tasks are done, run the full local checks (`pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm e2e`).
6. Commit with Conventional Commits and `Refs: $ARGUMENTS`. Summarize for the owner in Spanish and suggest `/review-story $ARGUMENTS`.
