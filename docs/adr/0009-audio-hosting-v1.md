# ADR-0009: Chapter audio hosting for v1

- **Status:** Proposed — applied in v1 under the owner's delegated approval (2026-12-17); awaiting explicit confirmation
- **Date:** 2026-12-17
- **Deciders:** Owner, proposed by the orchestrator

## Context
Audio must not live in MongoDB (ADR-0008). v1 runs on the owner's machine. The BSB recordings are public domain.

## Options considered
- **A — Stream from openbible.com.** No storage, but it depends on their server and uses their bandwidth on every replay.
- **B — Local disk, served by a Route Handler.** Works offline, exact control of the file that was aligned.
- **C — Object storage.** Right for a public deploy; needs an account now for no benefit.

## Decision
**Option B for v1.** Files live in `.data/audio/` (gitignored). `GET /api/audio/[file]` supports byte ranges.
Chapters store a relative URL, so moving to option C in S-018 only changes that value.

## Consequences
- A serverless deploy cannot use this handler; S-018 must choose object storage.

## Verification
Range requests return 206 and seeking works in the Reader.
