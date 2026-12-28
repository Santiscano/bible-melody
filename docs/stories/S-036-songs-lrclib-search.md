---
id: S-036
title: "Songs API: find the LRCLIB entry by title and artist"
type: feature
status: in-review
size: M
epic: Songs
depends_on: [S-034]
adrs: [ADR-0010]
needs: [architect, licensing-guardian]
created_at: 2026-12-19
---

# S-036 — Songs API: find the LRCLIB entry by title and artist

## User story
As a learner (the owner), I want to add a song by sending only its YouTube link plus its title and artist, so that I do not have to look up the LRCLIB id by hand.

## Context
- In S-034 a request without `lrclibId` is a 422. The owner has to find the id on lrclib.net first.
- LRCLIB offers a search that returns several candidates, each with synced lyrics (or not), duration and ids. Choosing among them is a product rule, written here.
- Licensing today (S-034 verdict, conditions A1-A4): one LRCLIB request at a time, honor `Retry-After`, descriptive User-Agent, and A4 "one `GET /api/get/{id}` per accepted request; search is S-036 and gets its own check". A search is a new kind of call, so `licensing-guardian` must rule before it runs. A search answer already contains lyrics, so the plan should avoid a second call if allowed.
- The YouTube video's duration is not stored today (A5/Y3: only id and title). Whether duration may be read from YouTube for matching is a licensing question, not decided here.
- Lyrics stay private (ADR-0006, S-011): responses and logs carry ids, status, counts and reason codes only.
- Method fit: no card, stage or scheduling behavior; `learning-designer` not needed.

## Acceptance criteria

AC1 — One clear match
Given a valid token, a YouTube link to a new video, a `title` and an `artist`, no `lrclibId`, and LRCLIB has exactly one candidate with synced lyrics
When the owner sends the add-song request
Then the answer is 202 with a `songId`, and ingestion finishes as in S-034 (`pendingTranslation`, same lines, times, title and provenance)
And the provenance records which LRCLIB id was chosen and that it was found by search

AC2 — Several candidates: synced lyrics first
Given the search returns several candidates and only some have synced lyrics
When the owner sends the request
Then candidates without synced lyrics are never chosen
And among the rest, the one whose duration is closest to the video's duration is chosen when the video duration is known and the difference is within a tolerance fixed at planning (for example a few seconds)

AC3 — Ambiguous result fails with a reason (negative)
Given several synced candidates remain and none is clearly better (no video duration, or more than one inside the tolerance)
When ingestion runs
Then the song ends `failed` with reason `lyricsAmbiguous`, nothing partial is visible, and no lyric text is in any answer
And the owner can retry by sending the same request with an explicit `lrclibId`

AC4 — No match (negative)
Given the search returns zero candidates, or none with synced lyrics
When ingestion runs
Then the song ends `failed` with reason `lyricsNotFound` and nothing is visible to the learner

AC5 — Explicit id still wins
Given a request that carries `lrclibId`
When the owner sends it, with or without `title` and `artist`
Then no search call is made and the behavior is exactly S-034's (one `GET /api/get/{id}`)

AC6 — Input rules (negative)
Given a request with neither `lrclibId` nor both `title` and `artist`
When the owner sends it
Then the answer is 422 naming the missing field(s), nothing is stored and no request leaves the server to YouTube or LRCLIB

AC7 — LRCLIB limits are kept (negative)
Given LRCLIB is rate limited (429/503 with `Retry-After`), or is busy with another request
When a search-based request runs
Then the search goes through the same one-at-a-time queue and the same not-before deadline as `GET /api/get/{id}`, with the same User-Agent
And inside the deadline no LRCLIB call goes out and the song ends `failed` with `lyricsUnavailable`

AC8 — Bounded calls and private data
Given any search-based request
Then it makes at most one search call and at most one additional lyrics call to LRCLIB, never a crawl or a prefetch of other candidates
And the candidate list, lyrics and Spanish never appear in responses or logs, and only the chosen entry's lyrics are stored

AC9 — Same duplicate rules
Given a song with the same YouTube video already exists (any state but `failed`)
When the owner sends the request, even twice at the same moment
Then there is still one song for that video and the existing id and status are answered, with no search made

## Out of scope
- Searching without `title` and `artist`, or guessing them from the YouTube title (open question below).
- A web form, picker UI, or showing candidates to the owner to choose from.
- Translating lyrics (S-035) or changing offsets/UI.
- Other lyrics providers or fallback to a second source.
- Batch adds.

## Open questions
- Minimum: should `title` and `artist` be required together, or may the app derive them from the YouTube video title when missing? The story requires both (AC6) to stay predictable. (Owner)
- Video duration for matching: may it be read from YouTube (it is not stored today, A5/Y3)? If not, AC2 reduces to "synced first, ambiguous fails". (licensing-guardian)
- Duration tolerance and tie-break (seconds). (architect)
- Does a search answer carry full synced lyrics, so no second call is needed, and is using it that way within A4? (architect / licensing-guardian)
- Should the failed `lyricsAmbiguous` answer list candidate ids (ids only, no text) so the owner can pick one? Helpful, but it widens the response. (Owner)
- Licensing A4 wording must be amended in S-034's verdict or a new verdict, since search is a new call. (licensing-guardian)

<!-- Sections below are appended by agents during the workflow -->

## Plan
- `chooseLyrics` (`src/server/domain/lyrics-match.ts`, pure): synced only; exact normalized title and artist first when any candidate has them; identical lyrics count once; one left is chosen, else ambiguous with ids.
- `fetchSongSource(link, wanted)`: `wanted` is an id or `{ title, artist }`. One LRCLIB call either way (a search answer carries the lyrics), through the S-034 queue and the S-037 deadline.
- Schemas: `lrclibId` optional with a refinement; reason `lyricsAmbiguous`; `candidateIds` on the record and the status answer; `foundBy: "search"` in the provenance. The browser form still requires the id (out of scope); its progress page shows the new reason.
- AC2 without duration: licensing condition 5 forbids reading the video length, so it reduces to "synced first, else ambiguous".
- No new collection, index or dependency.

## Licensing
(licensing-guardian, 2026-12-28; terms: https://lrclib.net/docs.md) **OK-personal-only**; public release BLOCKED without a licensed lyrics provider or publisher permission.
1. **A4' (replaces S-034 A4).** One LRCLIB call per accepted request: `GET /api/get/{id}` with an id, otherwise one `GET /api/search`. No second call, paging, prefetch or automatic retry.
2. The search shares A1's queue, A2's deadline and A3's User-Agent.
3. Unchosen candidates stay in memory and are discarded; only the chosen entry is stored, with `lrclibId`, `fetchedAt` and "found by search".
4. Ambiguous: ids only; no candidate text in responses, logs or errors; fixtures use invented lyrics.
5. Do not read the YouTube duration.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1, AC3-AC9 | `tests/integration/songs-search.test.ts` | pass |
| AC1-AC4 | `tests/unit/lyrics-match.test.ts` | pass |
| AC6 | `tests/unit/songs-api-input.test.ts` (S-034 AC5 row changed: without an id, title and artist are named too) | pass |

## Owner decisions (Gate 1, 2026-12-19)
- Approved. `title` and `artist` are both required when no `lrclibId` is sent; never derived from the YouTube title.
- An ambiguous match answers with the candidate LRCLIB ids only (no lyrics).
- Ships after S-037.

## Owner decisions (2026-12-28)
- The owner asked for every pending story to be finished in one run. Gate 1 and Gate 2 are recorded under that blanket approval; no individual review of this story or plan took place. Gate 3 (merge) stays with the owner.

## Handoffs
### product-owner — 2026-12-19
- Changed: story drafted from the S-034 seed.
- How to verify: read the ACs; each names an observable answer or state.
- Open issues: see Open questions.

## Review
### code-reviewer (2026-12-28): CHANGES REQUESTED, fixed
- Fixed: one incomplete LRCLIB record made the whole search fail. Such records are left out; only when none can be read the answer is `lyricsUnavailable`.
- For the owner: a single synced result is accepted even if its title and artist differ from the request, as AC1 says. The alternative is to ask with its id.
- Nit left: the form schema uses a fake id to go past validation of a field already marked wrong.

(code-reviewer)

## QA
(qa-engineer)
