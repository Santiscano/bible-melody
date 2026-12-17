---
description: Produce the technical plan, ADRs and licensing verdict for an approved story, then stop at Gate 2
argument-hint: S-XXX
---

Story: $ARGUMENTS

1. Locate `docs/stories/$ARGUMENTS-*.md`. Verify status is `approved` (or the story is a spike, `type: spike`). If not, stop and tell the owner.
2. Delegate to `architect`: write the `## Plan` section and any `Proposed` ADRs.
3. If the Plan says licensing review is needed (or the story is S-000), delegate to `licensing-guardian` in parallel to write `## Licensing`.
4. If the plan changes learning behavior, ask `learning-designer` to confirm the Plan matches `docs/learning-method.md`.
5. Set status `planned`. Present to the owner (in Spanish): task list by agent, new ADRs (one-line decision each), licensing verdicts, risks, decisions needed.
6. **GATE 2** — ask the owner to approve the plan and accept/reject each ADR. Record their decisions (ADR status lines updated by you only on explicit approval). Set `plan-approved` only after approval.

For a spike (`type: spike`): after Gate 2, the "implementation" is the research itself; outputs are documents and a small throwaway script under `spikes/`, not product code.
