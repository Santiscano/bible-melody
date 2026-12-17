---
name: nextjs-server-mongodb
description: Conventions for the server side of the single Next.js app — Route Handlers, Server Actions, server-only modules, MongoDB Atlas free cluster access with the official driver and Zod, indexes, storage budget, content scripts. Use whenever writing or reviewing code in src/server, src/app/api, src/schemas or scripts/.
---

# Next.js server + MongoDB conventions

Source of truth: ADR-0008.

## Layout
```
src/schemas/            Zod schemas (Version, Chapter, Verse, Song, LyricLine, Card, ReviewLog, AppConfig, API inputs)
src/server/db/client.ts       cached MongoClient (globalThis singleton in dev)
src/server/db/collections.ts  typed accessors: db.collection<Chapter>("chapters") …
src/server/domain/            pure logic: scheduler.ts, ladder.ts, queue.ts (no I/O, inject `now`)
src/server/repositories/      all MongoDB queries live here
src/server/services/          orchestrate repositories + domain; called by actions and route handlers
src/app/api/**/route.ts       thin HTTP layer
src/app/**/actions.ts         Server Actions ("use server"), thin
scripts/content/*.ts          pipeline commands (tsx), reuse schemas + repositories
scripts/db/ensure-indexes.ts · scripts/db/backup.ts
```

## Rules
- Every server module starts with `import "server-only"` (except scripts). Route handlers must not export `runtime`: Cache Components rejects it and always uses Node.js.
- Validate **all** inputs with Zod (`schema.parse`) at the edge (route handler / action). Validate documents read back from MongoDB in tests, not on every read.
- Types come from `z.infer<typeof Schema>`; no duplicate hand-written interfaces.
- Repositories are the only place that imports the driver. Services never build queries.
- Domain functions take `now: Date` as a parameter; never call `new Date()` inside `domain/`.
- Errors: domain errors → mapped once to `{ code, message }` + HTTP status in route handlers; Server Actions return `{ ok: false, code }` instead of throwing to the client.
- `_id` conventions: natural string keys where stable (`"EASY:JHN.1"`), `ObjectId` for user-generated docs (cards, logs).
- Never use `$where` or server-side JavaScript (not supported on free clusters).
- Projection: always project only the fields the UI needs (chapters can be tens of KB).
- Sorting must be backed by an index (free cluster has a 32 MB in-memory sort limit).

## Free-cluster budget
- MongoDB stores text, translations, timings and learning state only. **No audio, images, video, GridFS or raw API dumps.**
- Pipeline writes use `bulkWrite` in batches of ≤ 500 with a short pause between batches (~100 ops/s limit).
- Any story that adds content records the estimated size growth; `pnpm db:stats` prints collection sizes.

## Indexes
Declared in `scripts/db/ensure-indexes.ts` (idempotent `createIndex`). Adding a query that filters/sorts on new fields requires adding its index in the same PR.

## Env
`MONGODB_URI`, `MONGODB_DB`; content keys only used by scripts (`YOUVERSION_APP_KEY`, `BIBLE_BRAIN_API_KEY`, `ANTHROPIC_API_KEY`, `DEEPL_API_KEY`). Server secrets are never prefixed `NEXT_PUBLIC_`. `.env.example` documents all variables.

## External HTTP (scripts)
`fetch` with `AbortSignal.timeout`, retries with exponential backoff, descriptive `User-Agent`, respect provider rate limits.
