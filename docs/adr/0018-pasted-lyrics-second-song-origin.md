# ADR-0018: Pasted lyrics are a second song origin, saved in one request

- **Status:** Accepted (owner, 2026-12-29, with the S-046 plan at Gate 2)
- **Date:** 2026-12-29
- **Deciders:** Owner (human), proposed by `architect`
- **Related stories:** S-046. Adds a second way in to ADR-0010; uses the paste + tap fallback of ADR-0006.

## Context
- Every stored song says its lyrics came from LRCLIB: `SongSource.lrclib` is required, `Song.lyrics.source` and
  `cards.snapshot.lyrics.source` only accept `"lrclib"`, and the credit is fixed text. S-046 adds songs whose lyrics the
  admin pastes and times by hand, and they must not claim LRCLIB.
- The S-046 licensing verdict (P1-P3, P5) asks for a closed origin choice with its detail, URL, date and license, stored
  with the song and copied to its lyric cards.
- Songs, waiting songs, cards and local `source.json` files already exist and must keep working.
- ADR-0010 answers first and fetches later (`after()`), because LRCLIB may be slow. A pasted song has its lyrics and
  times in the request; only the video title and channel are missing (one YouTube oEmbed call).
- Solo developer, private app, MongoDB Atlas free cluster.

## Options considered

### Stored shape
#### Option A — add a second variant next to the LRCLIB one
- Pros: every existing document and file is still valid as it is; no migration; the type checker shows each place that
  assumed LRCLIB.
- Cons: `SongSource` has two optional fields of which exactly one must be present (checked by the schema).
#### Option B — one new `origin` field for all songs
- Pros: a single uniform shape.
- Cons: rewrites stored songs, waiting songs, cards and local files, or needs a reader for both shapes. Risk with no gain.
#### Option C — keep `"lrclib"` and use a fake id for pasted songs
- Pros: almost no code.
- Cons: false provenance; breaks golden rule 4 and AC1.

### When the song is stored
#### Option 1 — the ADR-0010 flow: store `ingested`, answer, finish in `after()`
- Pros: one flow.
- Cons: lyrics would sit in `request`; if the process stops or YouTube does not answer, the admin has already left the
  screen and must tap everything again.
#### Option 2 — check the video first, then store the song once, already `pendingTranslation`
- Pros: a refused save stores nothing and the taps are still on screen; a pasted song is never `ingested` or `failed`.
- Cons: the admin waits for one YouTube call (15 s at most).

## Decision
We choose **Option A + Option 2**, because existing data stays untouched and a failed save never costs the admin their taps.

- `SongSource` holds exactly one of `lrclib` (unchanged) or `pasted` (the origin). `Song.lyrics` and
  `cards.snapshot.lyrics` accept their current `lrclib` shape or
  `{ source: "pasted", origin, fetchedAt, license }`, where `fetchedAt` is the date the lyrics were added.
- `origin` is one of `{ kind: "officialSite", detail, url }`, `{ kind: "booklet", detail }`, `{ kind: "byEar", detail? }`.
  The URL is `http` or `https` only and the app never requests it.
- Saving checks access, input, duplicates and the video, in that order. Then one atomic write creates the
  `song_ingestions` record as `pendingTranslation`, or replaces a `failed` or interrupted one with a new attempt number.
  Of several concurrent saves, exactly one wins. Translation and publication are the existing ones.
- Tapped times are video times, so the song is stored with `offsetMs: 0`.

## Consequences
- Positive: no migration, collection, index, dependency or service; the songs API does not change; the in-session path
  works for pasted songs because `source.json` carries the origin.
- Negative / risks: code from before this story cannot validate a pasted song, so rolling back means removing pasted songs
  first or leaving them alone. Pasted songs have no marks for instrumental parts: a line lasts until the next one starts.
- Follow-up: re-syncing a published song needs its own story. A public release needs a new licensing verdict.

## Verification
- S-046 tests: existing fixtures parse and build the same song as before; two concurrent saves leave one record; a late
  LRCLIB worker cannot overwrite a pasted song.
- Owner check after merge: one real song pasted and tapped, with at least 90% of lines within ±500 ms (the ADR-0006 bar).
- Revisit if a third lyrics origin appears.
