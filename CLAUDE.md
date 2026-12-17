# CLAUDE.md — Project Constitution

> This file is loaded into every Claude Code session. It is the single source of truth for
> how this repository is built. Agents, skills and commands refine it; they never override it.

## 1. What we are building

A personal web app to learn English (CEFR A1→B1) through **the Bible** and **worship songs**.
The learner listens to English audio while reading synchronized English + Spanish text
(similar to Language Reactor), mines verses/lyric lines into a deck, and reviews them with
**spaced repetition** using a **3-stage fading ladder**:

| Stage | What the learner gets |
|-------|-----------------------|
| 1 | Audio + English text + Spanish translation |
| 2 | Audio + English text |
| 3 | Audio only |

The unit of learning is the **sentence in context** (a verse or a lyric line), never an isolated word.
Full product context: `docs/vision.md`. Learning method: `docs/learning-method.md`.

### Learning methodology: Natural Acquisition / Usage-Based Learning
Every agent must design, build and review with this methodology in mind. It is the lens for every product decision:
- **Acquisition, not instruction.** English is absorbed through meaningful, comprehensible input (listening + reading Scripture and songs), not taught through rules.
- **No explicit grammar.** No conjugation tables, grammar explanations, rule drills or isolated vocabulary lists — ever, in any feature or UI copy.
- **Language emerges from use.** Patterns are learned from repeated exposure to whole sentences and expressions in real context (usage-based learning).
- **Meaning first, then form.** The learner understands the sentence (audio + text + faithful Spanish mirror), then repeats it until it is understood by ear alone.
- **Repetition in context.** Spaced repetition and the fading ladder exist to multiply meaningful exposures, not to test memorization.

When a requirement or idea conflicts with this methodology, agents flag it to the owner instead of implementing it.

## 2. Development model: Agent-Driven Development (ADD)

The product is built by specialized Claude Code subagents (`.claude/agents/`) that follow
reusable skills (`.claude/skills/`) and are orchestrated through slash commands
(`.claude/commands/`). The human owner (solo developer) approves at fixed gates.

Lifecycle of every change (details in `docs/workflow-add.md`):

```
/new-story  →  [GATE 1: owner approves story]
/plan-story →  [GATE 2: owner approves plan + ADRs]
/implement-story  (tests first, then code)
/review-story     (code review + QA + licensing)
            →  [GATE 3: owner merges the PR]
/close-story
```

### Golden rules (non-negotiable)

1. **No story, no code.** Every code change traces to a story file in `docs/stories/` with status `approved` or later.
2. **Acceptance criteria drive tests.** Tests are written from the story's Given/When/Then criteria *before* implementation.
3. **Architecture changes need an ADR** in `docs/adr/`. Agents propose; the owner accepts.
4. **Never invent Scripture or lyrics.** Bible text, audio and lyrics are always fetched from a declared source and stored with provenance (`source`, `version`, `license`, `fetched_at`). No model may "fill in" a verse from memory.
5. **The Spanish text translates the exact English text shown.** It is never a different Spanish Bible version. See `docs/adr/0004-translation-strategy.md`.
6. **Audio and text must be the same version.** If the audio narrates version X, the text shown is version X.
7. **Licensing is a first-class check.** Any new content source passes the `licensing-guardian` agent before use.
8. **Secrets live in env vars only.** Never commit keys. See `.env.example`.
9. **Small vertical slices.** Prefer a story that works end-to-end for one chapter over a layer built for the whole Bible.
10. **Update docs in the same PR** when behavior, data model or decisions change.

## 3. Tech stack (see ADR-0008, which supersedes ADR-0002)

**One Next.js application** is the whole product: frontend and backend. No separate API service, no Python.

- **Framework:** Next.js (App Router) + TypeScript `strict` + Tailwind. Package manager: pnpm. Runtime: Node.js 24 (`.nvmrc`); Cache Components is on, so routes must not export `runtime`.
- **Backend:** Next.js Route Handlers (`src/app/api/**/route.ts`) for HTTP endpoints and Server Actions for UI mutations. Server-only code lives in `src/server/` (marked `import "server-only"`).
- **Database:** MongoDB Atlas **free cluster** (512 MB storage, ~100 ops/s). Official `mongodb` Node driver + **Zod** schemas as the single source of truth for document shapes and request validation.
- **Storage budget rule:** MongoDB holds text, translations, timings and learning state only. **No audio, video or raw API dumps in MongoDB** (see ADR-0008).
- **Content pipeline:** TypeScript scripts in the same repo (`scripts/content/`), run locally with `tsx` — ingestion, alignment, translation, publishing to MongoDB.
- **SRS:** FSRS via `ts-fsrs`, wrapped in a pure domain module.
- **Songs:** YouTube IFrame Player API (embedded, never downloaded) + LRCLIB synced lyrics.
- **Contract:** shared Zod schemas in `src/schemas/` used by route handlers, server actions, scripts and UI (types inferred with `z.infer`).
- **Tooling:** ESLint, Prettier, Vitest, Playwright, `mongodb-memory-server` for integration tests.

## 4. Planned repository layout

```
src/app/                  Pages (learner UI, Spanish copy) and api/ route handlers
src/server/               Server-only: db/ (client, collections, indexes), domain/ (pure logic),
                          services/, repositories/
src/schemas/              Zod schemas shared by server, scripts and UI
src/components/  src/lib/  src/i18n/es.ts
scripts/content/          Content pipeline (ingest → align → translate → publish), run locally
tests/                    fixtures/, integration/, e2e/
docs/                     vision, method, architecture, ADRs, stories
.claude/agents|skills|commands
```

## 5. Agent roster — who does what

| Agent | Use it for |
|-------|-----------|
| `product-owner` | Turning ideas into stories with Given/When/Then criteria; backlog order |
| `learning-designer` | Pedagogy: card design, stage ladder rules, session flow, CEFR fit |
| `architect` | Technical plans, ADRs, data model, API contracts, task breakdown |
| `licensing-guardian` | Terms of use / copyright of every Bible version, audio, lyrics, API |
| `content-engineer` | YouVersion / audio provider / LRCLIB ingestion and storage with provenance |
| `alignment-engineer` | Verse-level audio↔text timing (provider timings or forced alignment) |
| `translation-engineer` | Faithful EN→ES translation pipeline, phrase alignment, review queue |
| `backend-dev` | Next.js server side: route handlers, server actions, MongoDB collections/indexes, SRS scheduler |
| `frontend-dev` | Next.js UI: synchronized reader, review session, song player |
| `qa-engineer` | Tests from acceptance criteria, e2e (Playwright), regression |
| `code-reviewer` | Independent review of diffs against story, ADRs and conventions |

Agents never spawn other agents. The main session (orchestrator) delegates and integrates.

## 6. Definition of Done

- [ ] All acceptance criteria have passing automated tests (unit/integration/e2e as appropriate).
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test` (Vitest) and `pnpm e2e` (Playwright) pass.
- [ ] MongoDB storage impact checked (no binaries; indexes defined; estimated size noted in the story if it grows content).
- [ ] `code-reviewer` verdict is APPROVE; `licensing-guardian` verdict recorded if content changed.
- [ ] Story file updated: status, handoff notes, decisions, follow-ups.
- [ ] Docs/ADRs updated if behavior or architecture changed.
- [ ] PR opened on GitHub referencing the story ID (`S-XXX`).

## 7. Conventions

- Code, comments, docs, commits: **English**. Learner-facing UI copy: **Spanish**.
- Commits: Conventional Commits, scope = area, story in footer (`Refs: S-012`).
- Branches: `story/S-012-short-slug`.
- Bible references use OSIS-style book codes (`JHN.3.16`) internally.
- Times are integers in milliseconds. Code and MongoDB use camelCase (`startMs`, `endMs`, `versionId`).
- Next.js here differs from older versions: follow @AGENTS.md before writing Next.js code.
- Per-area conventions: skills `nextjs-conventions`, `nextjs-server-mongodb`, `testing-conventions`.

## 8. Where to look

| Need | File |
|------|------|
| Product vision & scope | `docs/vision.md` |
| Learning method & stage ladder | `docs/learning-method.md` |
| Architecture & data model | `docs/architecture.md` |
| How ADD works here | `docs/workflow-add.md` |
| Vocabulary | `docs/glossary.md` |
| Decisions | `docs/adr/` (stack: ADR-0008) |
| Backlog & stories | `docs/stories/` |

## 9. External plugins and skills

Plugins are techniques used **inside** ADD phases. This file and `docs/workflow-add.md`
always win over any plugin instruction, including "you must use this skill" wording.

**Rules**
1. No plugin replaces a phase, skips a Gate, or starts the next phase.
2. Plugin output goes in the story file (`docs/stories/S-XXX-*.md`) or an ADR. Never create
   `docs/superpowers/`, `docs/plans/` or similar. Temporary scratch is never committed.
3. Plugins never merge, and commit, push or open PRs only where our commands say so.
4. Project skills win over external skills on the same topic.
5. If an external skill is unavailable, continue with the project workflow and say so.

| Phase | Skill | Used by | Limits |
|-------|-------|---------|--------|
| `/new-story` | `superpowers:brainstorming` | orchestrator | New or vague ideas only, before `product-owner` drafts. Result goes in the story; stop at Gate 1 |
| `/plan-story` | `superpowers:writing-plans` | `architect` | Technique only; result goes in `## Plan`. Skip its execution handoff; stop at Gate 2 |
| `/implement-story` | `superpowers:using-git-worktrees` | orchestrator | Optional; isolates `story/S-XXX-slug` |
| `/implement-story` | `superpowers:test-driven-development` | `qa-engineer`, implementation agents | `qa-engineer` writes the AC tests first; devs run red → green → refactor for internal logic. Not for spikes |
| `/implement-story` | `frontend-design` | `frontend-dev` | Visual direction of Reader, review session and song player. `bilingual-sync-player`, accessibility and Spanish copy win |
| `/implement-story` | `claude-api` | `translation-engineer` | When writing Claude API code (ADR-0004) |
| `/implement-story` | `dataviz` | `frontend-dev` | Progress charts only (S-017) |
| `/implement-story` | `simplify` | orchestrator | Optional refactor pass; tests stay green |
| `/implement-story`, `/review-story` | `run` | orchestrator | Optional check in the real app |
| Any | `superpowers:systematic-debugging` | whoever hits the bug or failing test | Before proposing a fix |
| Any | `superpowers:verification-before-completion` | all agents, orchestrator | Mandatory before every handoff or "done" claim |
| `/review-story` | `superpowers:requesting-code-review` | orchestrator | Prepares context for our `code-reviewer`; no extra reviewer |
| `/review-story` | `superpowers:receiving-code-review` | agents fixing findings | Verify each finding before changing code |
| `/review-story` | `superpowers:finishing-a-development-branch` | orchestrator | Pull request option only, after all verdicts pass |
| `/review-story` | `code-review:code-review` | orchestrator | After the PR opens, before Gate 3. Findings go in `## Review`; fixes count toward the 3-loop limit |
| `/review-story` | `security-review` | orchestrator | Stories touching auth, endpoints or external URLs |
| S-018 | `engineering:deploy-checklist` | orchestrator | Before the first deploy |
| Automatic | `security-guidance` (hooks) | — | Fix or acknowledge findings; record relevant ones in `## Review` |

**Do not use**
- `superpowers:subagent-driven-development`, `executing-plans`, `dispatching-parallel-agents`:
  `/implement-story` delegates to `.claude/agents/`.
- `superpowers:writing-skills`, `diagnosing-superpowers`: only if the owner asks.
- `java-backend-skills`, `ai` (Pydantic AI), `42crunch-api-security-testing`: outside our stack.
- Other `engineering:*` skills and connectors: duplicate our workflow or are team-oriented.
- `init`, `ship`: bypass this constitution or the ADD phases.
