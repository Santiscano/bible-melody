---
description: Independent review (code-reviewer + qa-engineer + licensing-guardian if needed), loop fixes, open the PR, stop at Gate 3
argument-hint: S-XXX
---

Story: $ARGUMENTS

1. Set status `in-review`.
2. In parallel:
   - `code-reviewer` → `## Review` with verdict.
   - `qa-engineer` → run all suites + e2e, update `## Test map`, write `## QA` verdict.
   - `licensing-guardian` → only if content sources, stored content or attribution changed.
3. If any verdict is CHANGES_REQUESTED / FAIL / BLOCKED: delegate fixes to the owning agents, then re-run step 2. Max 3 loops; then stop and ask the owner.
4. When all pass: push the branch and open a GitHub PR (`gh pr create`) titled `$ARGUMENTS: <story title>` whose body contains the user story, AC checklist with test links, ADRs touched, licensing verdicts, and how to verify manually.
5. **GATE 3** — tell the owner (in Spanish) the PR link and what to check. The owner merges. Then suggest `/close-story $ARGUMENTS`.
