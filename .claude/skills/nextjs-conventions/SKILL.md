---
name: nextjs-conventions
description: UI conventions for the single Next.js app (App Router, TypeScript strict, Tailwind, Server vs Client Components, data via server services and Server Actions, shared Zod types, media components, Spanish copy). Use whenever writing or reviewing pages, components or client utilities.
---

# Next.js UI conventions

Server-side rules (route handlers, actions, MongoDB) are in the `nextjs-server-mongodb` skill.

## Tooling
Next.js App Router · TypeScript `strict` · Tailwind · pnpm · ESLint + Prettier · Vitest + Testing Library · Playwright.

## Layout
```
src/app/(learn)/read/[version]/[chapter]/page.tsx
src/app/(learn)/review/page.tsx           (+ actions.ts)
src/app/(learn)/songs/[id]/page.tsx       (+ actions.ts)
src/app/(learn)/stats/page.tsx
src/components/player/   AudioSync, YouTubeSync, VerseList, Controls
src/components/review/   ReviewCard, GradeButtons
src/lib/sync.ts          pure time→index utilities (unit-tested, client-safe)
src/i18n/es.ts           all learner-facing strings
```

## Rules
- Server Components load data by calling `src/server/services/*`; Client Components never import `src/server/**` or the MongoDB driver.
- Mutations from the UI use Server Actions; handle `{ ok: false, code }` results with friendly Spanish messages.
- Types come from `src/schemas` via `z.infer`; no `any`, no duplicated types.
- All learner-facing strings come from `src/i18n/es.ts`.
- Pure logic (binary search, hysteresis, clip bounds) lives in `src/lib/` and is unit-tested; components stay thin.
- Media/sync components are small Client Components (`"use client"`); one shared audio element per page; clean up listeners and rAF loops on unmount.
- Env: only `NEXT_PUBLIC_*` values reach the client; no secrets there.
- Styling: Tailwind utilities; touch targets ≥ 44 px; dark mode supported.
