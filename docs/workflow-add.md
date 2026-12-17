# Agent-Driven Development (ADD) Workflow

## Roles
- **Owner (human):** sets direction, approves at gates, merges PRs. Single developer.
- **Orchestrator:** the main Claude Code session. Runs slash commands, delegates to subagents,
  integrates results, keeps the story file current. It does not skip gates.
- **Subagents:** specialists in `.claude/agents/`. Each has a narrow mandate, limited tools,
  and must write a handoff note into the story file.

## Artifacts
| Artifact | Location | Written by |
|----------|----------|-----------|
| Story | `docs/stories/S-XXX-slug.md` | product-owner (+ learning-designer) |
| Technical plan | `## Plan` section inside the story | architect |
| ADR | `docs/adr/NNNN-slug.md` | architect (proposes), owner (accepts) |
| Licensing verdict | `## Licensing` section inside the story | licensing-guardian |
| Tests | code | qa-engineer |
| Code | code | backend-dev / frontend-dev / content / alignment / translation engineers |
| Review | `## Review` section inside the story + PR comments | code-reviewer |

## Story status machine
```
draft → approved (Gate 1) → planned → plan-approved (Gate 2) → in-progress
      → in-review → done (Gate 3: PR merged) 
any → blocked (with reason)   |   any → dropped
```
Status lives in the story frontmatter `status:` field. Only the orchestrator changes it, and
only the owner's explicit message moves it across a gate.

## Phases

### 1. `/new-story <idea>`
- `product-owner` drafts the story from `docs/stories/_template.md`: user story, context,
  Given/When/Then acceptance criteria, out-of-scope, dependencies, size (S/M/L).
- If the story touches learning behavior, `learning-designer` reviews and edits criteria.
- Orchestrator presents the story → **Gate 1**.

### 2. `/plan-story S-XXX`
- `architect` writes the Plan: impacted modules, data model changes, API contract changes,
  task list (each task tagged with the agent that owns it), test strategy, risks.
- If a decision is architectural (new dependency, new service, data model shape, external API),
  architect drafts an ADR with status `Proposed`.
- If the story introduces or changes any content source, `licensing-guardian` writes the
  Licensing section with a verdict: `OK`, `OK-personal-only`, or `BLOCKED`.
- Orchestrator presents plan + ADRs → **Gate 2**. Owner may accept ADRs here.

### 3. `/implement-story S-XXX`
- Create branch `story/S-XXX-slug`.
- `qa-engineer` writes failing tests that encode each acceptance criterion (red).
- Implementation agents execute their tasks in dependency order (green), each running the
  relevant test suite before handing off.
- Refactor pass; all checks green locally.
- Each agent appends a **Handoff** note: what changed, files touched, how to verify, open issues.

### 4. `/review-story S-XXX`
- `code-reviewer` reviews the full diff vs. story, plan, ADRs, conventions. Verdict:
  `APPROVE` or `CHANGES_REQUESTED` with a numbered list.
- `qa-engineer` runs full test suites + e2e and verifies every criterion maps to a passing test.
- `licensing-guardian` re-checks if content or attribution UI changed.
- On CHANGES_REQUESTED the orchestrator loops back to implementation (max 3 loops, then ask owner).
- Orchestrator opens the PR with the story summary → **Gate 3** (owner merges).

### 5. `/close-story S-XXX`
- Mark `done`, record follow-ups as new draft stories, update `docs/stories/backlog.md`.

## Rules for the orchestrator
- Delegate with complete context: always pass the story path and the relevant docs/ADRs.
- Run independent subagents in parallel (e.g., backend-dev and frontend-dev against an agreed contract).
- Never let an agent change files outside its mandate; if it needs to, re-plan.
- If an agent is uncertain about a product question, stop and ask the owner — do not guess.
- Keep the owner's attention for gates; summarize, don't dump logs.

## Optional automation (later)
- Hooks in `.claude/settings.json`: run `eslint`/`prettier` after edits; block edits to `docs/adr/*`
  status lines from subagents; block committing `.env`.
- GitHub Actions CI mirroring the Definition of Done checks.
