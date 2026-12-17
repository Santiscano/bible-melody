# ADR-0001: Build the product with Agent-Driven Development in Claude Code

- **Status:** Accepted
- **Date:** 2026-12-16
- **Deciders:** Owner

## Context
Solo developer, limited time, wants the product built almost entirely by AI agents while
keeping control over product and architecture decisions.

## Options considered
- **A — Single general agent, ad-hoc prompts.** Fast to start; drifts, no traceability, context bloat.
- **B — Specialized subagents + skills + slash-command workflow with human gates.** More setup; repeatable, traceable, each agent has small focused context.

## Decision
Option B. Claude Code subagents in `.claude/agents/`, skills in `.claude/skills/`, workflow
commands in `.claude/commands/`, governed by `CLAUDE.md` and `docs/workflow-add.md`.
Stories are the unit of work; three human gates (story, plan, merge).

## Consequences
- Every change is traceable to a story and tests derived from acceptance criteria.
- Overhead per story is higher; mitigated by keeping stories small (vertical slices).
- Agent prompts are living documents: when an agent repeatedly makes the same mistake, fix its `.md` (and record it in the story's handoff).

## Verification
After 5 stories: review cycle time, number of review loops, and rework caused by drift. Revisit roster if an agent is never used or constantly overloaded.
