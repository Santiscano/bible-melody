# ADR-0009: Chapter audio hosting for v1

- **Status:** Accepted (2026-12-17), with Amendment 1 accepted at S-024 Gate 2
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
  (Proposed change in the amendment below: with the remote fallback, a deploy without local files still plays audio.)

## Verification
Range requests return 206 and seeking works in the Reader.

## Amendment 1 — remote fallback (S-024, accepted by the owner 2026-12-17)

### Context
The database is now in MongoDB Atlas, so a deployed app can read chapters, but it will not have
`.data/audio/` (163 MB, gitignored). Chapter documents store `audio.url = "/api/audio/<file>.mp3"`
and must not change. The files came from `https://openbible.com/audio/david/<file>`: the same
public-domain recording the verse timings were aligned to. Checked on 2026-12-17: it answers `206 Partial Content`
with `Accept-Ranges: bytes` and `Content-Type: audio/mpeg` for a `Range` request, and `404` for an unknown file.
It sends no `Access-Control-Allow-Origin` header.

### Options considered
- **B only (today).** Deploy has no audio. Rejected for S-018.
- **B + A as a fallback: local first, then a temporary redirect to the provider.** No storage, no bandwidth for us,
  no change to documents or the URL contract. Depends on openbible.com being up, and uses its bandwidth.
- **B + proxy (stream the provider's bytes through our handler).** Same origin, but every byte and seek goes through
  our function (cost and time limits on serverless), so the story rules it out.
- **C (object storage).** Still possible later. It needs an account and an upload step, with no benefit yet.

### Decision
**B, with A as the fallback.** `GET /api/audio/[file]` keeps serving local files (200/206) when they exist. When a
valid name has no usable local file (missing, empty, not a regular file or unreadable), it answers **`307 Temporary Redirect`** to
`https://openbible.com/audio/david/<file>` with `Cache-Control: public, max-age=3600`. The base URL is a constant in
code (`BSB_AUDIO_BASE_URL`), shared with the content pipeline. It is never read from the request or from an env var,
and names that fail the safe-name pattern get 404 with no redirect. As defense in depth, the URL builder
(`remoteAudioUrl`) also throws for any name containing `/ \ : ? # %`, and unless the result stays on the
`openbible.com` origin under `/audio/david/`. The handler sends no HEAD check to the provider.
A provider 404 reaches the browser and the Reader shows its "audio not available" state.
Deciding reason: it makes the deployed app play exactly the aligned recording, with zero storage and zero data changes,
and it can be undone, because a temporary redirect is not cached forever.

### Consequences
- Positive: S-018 can deploy to any host, serverless included, without object storage. Local development still works offline.
- Negative: playback in a deploy depends on openbible.com being available, and replays use their bandwidth, not ours.
  A cached redirect can outlive a newly added local file by up to one hour.
- The Reader must keep a plain `<audio>` element. Adding `crossOrigin`, Web Audio (`createMediaElementSource`) or a
  `fetch()` of the audio would need CORS headers that the provider does not send. A future CSP must allow
  `media-src https://openbible.com`. A future `Cross-Origin-Embedder-Policy: require-corp` would block the audio.
- Licensing (S-024 verdict, 2026-12-17): the files are public domain or CC0, but openbible.com publishes no usage or
  bandwidth policy. Hotlinking is acceptable at single-user level. Before a public or multi-user release, either
  mirror the byte-identical files (option C, preferred) or get OpenBible's courtesy agreement. Until then a deployed
  instance stays private and behind auth.
- S-018 still decides: hosting and auth; whether relying on openbible.com is acceptable for a public release or the
  files are mirrored to object storage (option C, which only changes what the handler redirects to or serves);
  the CSP and security headers.

### Verification
Integration tests: local 200/206 with no redirect, 307 with the exact `Location` for a missing file, and 404 with no
`Location` for unsafe names. A live end-to-end check plays and seeks John 3 through the redirect.
Revisit if openbible.com becomes unavailable or slow, or when S-018 chooses hosting.
