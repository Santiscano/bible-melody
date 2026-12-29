---
id: S-046
title: "Songs: add a song by pasting its lyrics and syncing them by hand"
type: feature
status: in-review
size: L
epic: Songs
depends_on: [S-011, S-018, S-034, S-035, S-038]
adrs: [ADR-0006, ADR-0010, ADR-0011, ADR-0014, ADR-0015, ADR-0018]
needs: [architect, licensing-guardian]
created_at: 2026-12-29
---

# S-046 — Songs: add a song by pasting its lyrics and syncing them by hand

## User story
Como estudiante (and admin), I want to add a song by pasting its English lyrics and tapping when each line starts
while the video plays, so that I can listen to and study songs that LRCLIB does not have.

## Context
- Owner's words (verbatim): "quisiera saber como podemos hacer con canciones que no tengan su letra en la web de https://lrclib.net/ ? tu podrias hacerlo o que estrategia podriamos implementar ?" Then "si hazlo" to drafting
  "Agregar una canción pegando la letra y sincronizándola a mano".
- ADR-0006 already chose paste + tap-to-sync as the fallback when LRCLIB has no synced lyrics. It was never built.
- Today a song can only be added from an LRCLIB entry (S-038), and a song's stored origin requires LRCLIB details
  (`SongSource.lrclib` in `src/schemas/songs.ts`; lyric provenance elsewhere also assumes LRCLIB). The origin must be
  extended while existing songs keep working (architect).
- The song page credits LRCLIB with fixed text today; a pasted song must not claim that origin.
- Constraints: YouTube audio is never downloaded or extracted and there is no automatic alignment; the player stays
  visible. Lyrics are never invented or completed by a model; their origin is required. Lyrics are private: never in
  logs, git or responses to non-admins; the admin's own editing screen necessarily shows them.
- Method fit: this adds real content (whole lines in context); no cards, stages, scheduling or grammar features.

## Acceptance criteria

AC1 — Add, sync and publish (happy path)
Given an admin on the add-song page chooses to paste the lyrics
When they enter a YouTube link, title, artist, the English lyrics (one sung line per row) and where the lyrics were copied from, tap once when each line starts while the video plays, and save
Then the song goes through the same automatic Spanish translation and publication as any song
And its normal song page highlights each line, in English and Spanish, from the tapped time until the next line starts
And it shows the declared origin of the lyrics and does not credit LRCLIB
And its lines can be mined into the deck like those of any other song

AC2 — The pasted text is the text
Given pasted lyrics with blank lines and a chorus that appears twice
When the admin continues to syncing
Then blank lines are ignored and every other line is kept, in order and with the same words, including repeats
And the admin can go back and edit the lines before syncing

AC3 — Tapping while the video plays
Given the syncing screen with the video playing
When the admin presses the tap button or the tap key
Then the current video time becomes the start of the next line, that line is marked as timed and the following one is shown as next
And the video stays visible and can be paused and resumed without losing taps

AC4 — Correcting a tap
Given some lines are timed and one tap was wrong
When the admin undoes the last tap, or chooses to redo from an earlier line
Then the times from that line on are cleared, the lines before it keep theirs, and the video goes back to a few seconds before that line so they can tap again

AC5 — Check before saving
Given all lines are timed
When the admin plays the preview
Then the lines highlight in sync on this screen and they can still correct them (AC4)
And nothing is stored or translated until they press "Guardar"

AC6 — Incomplete syncing (negative)
Given one or more lines have no start time, or the video ended before the last tap
When the admin tries to save
Then saving is refused with a Spanish message that says how many lines are missing
And the taps already made are kept

AC7 — Missing or invalid fields (negative)
Given an invalid YouTube link, or an empty title, artist, lyrics or lyrics origin, or lyrics over the size limit
When the admin tries to continue
Then each problem field is marked with a short Spanish message, the typed values are kept and nothing is stored
And the same checks are applied on the server when saving, which also refuses start times that are not in increasing order

AC8 — Duplicate video (negative)
Given a song for the same YouTube video already exists in any state but `failed`
When the admin tries to continue or save
Then no second song is created and the page shows the existing song's state or link ("Esta canción ya estaba agregada")

AC9 — Video that failed with LRCLIB
Given an earlier attempt for this video ended `failed` (for example `lyricsNotFound`)
When the admin adds it by pasting the lyrics
Then it is accepted and replaces the failed attempt, ending in one published song

AC10 — Video cannot be played (negative)
Given the video is unavailable or cannot be embedded
When the syncing screen loads
Then it says so in Spanish, saving is not possible and no song is created

AC11 — Admins only (negative)
Given a visitor without a session, or a signed-in user with role `user`
When they open the screens of this flow or send a save request directly
Then nothing is stored and no external request is made
And the visitor is sent to login or refused, and the `user` sees "no disponible" without the form
And no lyric text is returned to them or written to any log

AC12 — Leaving midway
Given the admin has typed lyrics or made taps that are not saved
When they try to close, reload or leave the page
Then they are warned first, and if they leave anyway no song is stored

AC13 — Translation unavailable
Given the automatic translation cannot run when the song is saved
When the admin follows the song's progress
Then it waits with the same Spanish reasons and retry as other songs, the in-session translation can publish it, and the tapped times are unchanged

AC14 — Existing songs are unchanged (regression)
Given songs already published or waiting from LRCLIB, and the current add-by-LRCLIB form
When this story is released
Then they play, translate, publish, can be mined and show their LRCLIB credit exactly as before

## Out of scope
- Automatic alignment or speech recognition; any download or extraction of YouTube audio.
- A model finding, writing or completing lyrics; fetching lyrics from other websites.
- Publishing the lyrics or timings to LRCLIB.
- Word-level sync or karaoke.
- Editing or re-syncing published songs (to fix one, a later story).
- Importing LRC files or pasted timestamps.
- Saving unfinished drafts to resume later.
- Changes to mining, cards, stages or the song player beyond the origin credit.
- Adding pasted songs through the bearer-token songs API.

## Open questions
1. **Split — resolved by the owner at Gate 1 (2026-12-29):** one story, size L, not split; without the preview and
   redo a wrong sync could not be fixed after saving.
2. **Leaving midway — resolved by the owner at Gate 1 (2026-12-29):** the warning is enough; no saved drafts (AC12).
3. **Lyrics origin (licensing-guardian).** Which origins are acceptable (official site, booklet, video description,
   other), is free text enough, and what credit does the song page show? The ADR-0006 private-use limit still applies.
4. **Translation provider (licensing-guardian).** Does the S-035 verdict on sending lyrics to Gemini cover lyrics
   pasted by the admin?
5. **Architect.** How to extend the song origin and lyric provenance without breaking existing songs or lyric cards;
   size limits for pasted lyrics; how the tap key behaves when the keyboard focus is inside the YouTube player.

<!-- Sections below are appended by agents during the workflow -->

## Plan
(architect, 2026-12-29) Decision record: **ADR-0018 Pasted lyrics are a second song origin, saved in one request
(Proposed)**. No new dependency, collection, index, environment variable or data migration.

### How it works
1. `/songs/new` gets a link, "Pegar la letra", to a new page, `/songs/new/paste`. The LRCLIB form does not change.
2. **Details step.** The admin fills in the fields. "Continuar" asks the server to validate them and look for a duplicate.
   Nothing is stored.
3. **Sync step.** The video, the tap button and the lines are on one screen. The preview is this same screen played from
   the start, not a separate mode.
4. **Save.** The server checks everything again, confirms the video with YouTube and stores the song as
   `pendingTranslation`. The browser goes to the existing progress page `/songs/new/<id>`.
5. Translation, publication, retry, the in-session path, the song page and mining are the existing code.

### 1. Impacted areas

| Path | Change |
|------|--------|
| `src/lib/tap-sync.ts` (new) | Pure logic shared by browser and server (section 4) |
| `src/server/domain/lrc.ts` | Uses the shared "end of the last line" rule; same result |
| `src/schemas/content.ts`, `learning.ts`, `songs.ts` | Lyrics origin, inputs and results (sections 2 and 3) |
| `src/server/domain/song-build.ts`, `snapshot.ts` | Build the song and the card with either origin |
| `src/server/repositories/songs.ts`, `src/server/services/songs/index.ts` | Song page also reads `lyrics.source` and `lyrics.origin`; `SongView.credit` |
| `src/server/services/songs/sources.ts` | Extract `fetchVideoInfo` (YouTube oEmbed) from `fetchSongSource` |
| `src/server/repositories/song-ingestions.ts` | `savePastedSource` (one atomic write) |
| `src/server/services/songs/pasted.ts` (new) | `checkPastedSong`, `savePastedSong` |
| `src/app/(app)/songs/new/paste/` (new) | `page.tsx`, `PasteSongContent.tsx`, `actions.ts` |
| `src/app/(app)/songs/new/NewSongContent.tsx` | The link; carries `?v=<video id>` when present |
| `src/components/songs/` | New `PasteSongFlow.tsx`, `PasteSongDetails.tsx`, `LyricsSync.tsx`, `LyricsCredit.tsx`; `SongPlayer.tsx` uses the shared credit and player hook |
| `src/components/player/ClipPlayer.tsx` | Shared credit only |
| `src/lib/use-youtube-player.ts`, `src/lib/use-unsaved-warning.ts` (new), `src/lib/youtube.ts` | Player hook taken out of `SongPlayer`; leave warning; `getDuration` added to the player type |
| `next.config.ts` | `logging: { serverFunctions: false }` (section 6) |
| `src/i18n/es.ts` | New copy |
| `docs/architecture.md`, `.claude/skills/lyrics-and-youtube/SKILL.md` | Updated in the PR |

`scripts/content/` needs no change: `fetchSongSource` keeps returning a source with `lrclib` in its type, and `song-pull`,
`song-check` and `song-publish` carry the new origin through the shared schema and `assembleSong`.

### 2. Document model

```ts
// src/schemas/content.ts
PastedOrigin = discriminatedUnion("kind", [
  { kind: "officialSite", detail: 1..200 chars, url: http(s) only, max 500 },
  { kind: "booklet", detail: 1..200 chars },
  { kind: "byEar", detail?: 1..200 chars },
])
Song.lyrics = <today's lrclib object> | { source: "pasted", origin: PastedOrigin, fetchedAt: Date, license: string }
// src/schemas/learning.ts
CardDoc.snapshot.lyrics = <today's lrclib object> | the same pasted object   // still optional
// src/schemas/songs.ts
SongSource: `lrclib` becomes optional, `pasted?: PastedOrigin` is added; exactly one must be present
```

- **Existing data stays valid as stored**: songs, waiting songs, cards and `source.json`. No backfill.
- `fetchedAt` is the date the lyrics were added. `license` is the text `assembleSong` already stores.
- A card with no `lyrics` field keeps the LRCLIB credit, as today.
- A pasted record stores `request: { title, artist }` and `offsetMs: 0`. Tapped times are already video times.
- Lyrics and times live only in `source` while the song waits, and in `songs` once published. No raw paste, tap history or
  video duration is stored (P11).

### 3. Contracts
Two Server Actions in `src/app/(app)/songs/new/paste/actions.ts`. **The bearer-token songs API does not change.**

```ts
type PastedField = "youtubeUrl" | "title" | "artist" | "lyrics" | "originKind" | "originDetail" | "originUrl";
PastedSongDetails = { youtubeUrl, title, artist, lyrics: string, origin: PastedOrigin }
PastedSongInput   = PastedSongDetails & { startsMs: number[], durationMs: number }

type PastedRefusal =
  | { ok: false; code: "unauthenticated" | "forbidden" | "serverError" }
  | { ok: false; code: "invalidInput"; fields: PastedField[] }
  | { ok: false; code: "duplicate"; progress: SongProgress };        // id, state and link only
checkPastedSongAction(input): { ok: true; songId } | PastedRefusal
savePastedSongAction(input):  { ok: true; songId } | PastedRefusal
  | { ok: false; code: "missingTimes"; missing: number }
  | { ok: false; code: "badTimes" | "videoUnavailable" }
```

- **Limits:** 200 lines, 200 characters per line, 10,000 characters in total; title and artist 200 characters, as today.
  The longest local song has 105 lines, 64 characters in its longest line and 2,854 characters in total. The request stays
  far below the 1 MB limit of Server Actions.
- The browser sends the pasted text and the start times, never its own line list. The server splits the text with the same
  function, so times and lines cannot drift apart.
- **Times:** whole milliseconds, zero or more, at most 6 hours, each greater than the one before, the last one before
  `durationMs`. Fewer times than lines is `missingTimes`; anything else wrong is `badTimes`.
- Results never contain lyrics. The browser keeps what was typed, so nothing is echoed back.

**Order inside `savePastedSong`:** admin check (`getSongsAddAccess`) → validation → duplicate check → YouTube oEmbed (15 s) →
atomic write → `after(() => runAutoTranslation(id))`. A stop at any step stores nothing and keeps the taps on screen.

**Duplicates and failed attempts (AC8, AC9).** A video in `songs`, or with a record in any state but `failed`, is a duplicate.
`savePastedSource` inserts the record. If one exists, it replaces it only when it is `failed`, or `ingested` and untouched for
5 minutes (already shown as failed). That is the rule `restartIngestion` uses, and it also adds 1 to `attempt`:
- two saves at once: one wins and the other gets `duplicate`;
- a late LRCLIB worker cannot overwrite the pasted song, because its attempt number is old;
- a repeated click, or a retry after a lost answer, gets `duplicate` with the link to the song.

### 4. Tap logic (`src/lib/tap-sync.ts`, pure)
The state is only the list of start times. Lines are timed in order, so the next line is always `starts.length`.

| Function | Rule |
|----------|------|
| `lyricLines(text)` | Split into rows, trim the ends, drop blank rows. Words, order and repeats stay |
| `tap(starts, lineCount, timeMs, durationMs)` | Adds the rounded time. Ignored when all lines are timed, the time is not after the last one, or the video is over |
| `redoFrom(starts, index)` | Keeps the times before `index`. Undo is `redoFrom(starts, starts.length - 1)` |
| `rewindTo(startMs)` | 3 seconds before the cleared time, never below 0 |
| `keepMatching(starts, oldLines, newLines)` | After editing the lyrics, keeps the times up to the first changed line. A different video clears them all |
| `timedLines(lines, starts, durationMs)` | Each line ends where the next starts. The **last line** lasts 4 seconds or until the video ends, the rule LRCLIB songs already use |

Highlighting uses the existing `currentVerseIndex`.

### 5. Sync screen
- **Tap key: `T`.** Space plays and pauses, as on the song page. Held keys (`event.repeat`) are ignored. The tap button is
  below the video in the sticky block, always reachable, and never over the video (P8, P9).
- **Focus inside YouTube.** Keys pressed there never reach our page, and nothing is laid over the video to catch them. When
  the video starts playing and the focus is in the iframe, the focus moves to the sync section, so `T` works after pressing
  play in the video. If the admin goes back into the video, the button still works, and a line of help says «Con el video
  seleccionado, las teclas son de YouTube».
- **Playback (P10).** No autoplay. The video pauses when the tab is hidden or the player leaves the view.
- **"Guardar"** with missing times shows how many lines are missing and keeps the taps. It is disabled when the video cannot
  play, or the YouTube script fails to load (AC10).
- An expired session during a save shows a message and keeps the taps. It does not redirect.

**Leaving (AC12).** `useUnsavedWarning(dirty, onWarn)` is active while there are lyrics or taps not saved. `onWarn` pauses the
video first, so no dialog covers a playing video (P8).

| Way out | How it warns |
|---------|--------------|
| Close, reload, another site | `beforeunload` (the browser's own text) |
| Links in the app and "Cerrar sesión" | One listener on the window for clicks and form submits, with `window.confirm`. Sidebar and layout do not change |
| Back button | One extra history entry while there is unsaved work; Back asks, then stays or really goes back |

Next.js keeps a hidden copy of recent pages (Cache Components). The flow therefore clears its state when the page is
hidden and after a save, so the lyrics do not reappear later.

### 6. Privacy
- **Found while planning:** `next dev` prints the arguments of every Server Action in the terminal by default
  (`node_modules/next/dist/docs/app/api-reference/config/next-config-js/logging.md`, "Server Functions"). That would log the pasted lyrics, and it already
  affects the S-016 lyric correction action. `logging: { serverFunctions: false }` turns it off (AC11, P6).
- The new service logs the event, song id, reason code and error name only.
- Gemini receives lyric lines only, through the unchanged S-035 code (P7).

### 7. Storage impact
Text only, no binaries. A typical song of 40 to 60 lines takes about 20 to 30 KB once published; a waiting one takes about 5 KB.
The 200-line maximum is about 100 KB. The origin adds under 1 KB per song and per card. Fifty more songs are about 1.5 MB of the
512 MB. All queries are by `_id`: no new index.

### 8. Tasks
Tests come first (T1). The frontend tasks share `es.ts`, so one agent does them in order.

| # | Owner | Task and files | Depends on | Done when |
|---|-------|----------------|------------|-----------|
| T1 | `qa-engineer` | Failing tests for section 9, except e2e. Update the lists in `tests/integration/auth-coverage.test.ts` (two actions) and `tests/unit/repo-hygiene.test.ts` (new page) | Gate 2 | They fail because the code is missing |
| T2 | `backend-dev` | `src/lib/tap-sync.ts`, `src/server/domain/lrc.ts`, `next.config.ts` | T1 | `tap-sync` and existing `lrc-domain` tests pass |
| T3 | `backend-dev` | Origin: the three schemas, `song-build.ts`, `snapshot.ts`, `repositories/songs.ts`, `services/songs/index.ts`, and the return type in `sources.ts` | T1 | Origin tests and all existing song and card tests pass |
| T4 | `backend-dev` | Save: `fetchVideoInfo` in `sources.ts`, `song-ingestions.ts`, `pasted.ts`, `paste/actions.ts` | T2, T3 | Integration tests for AC7-AC9, AC11 and AC13 pass |
| T5 | `frontend-dev` | Credit: `LyricsCredit.tsx`, `SongPlayer.tsx`, `ClipPlayer.tsx`, `es.ts` | T3 | P5 texts show; LRCLIB credit is identical |
| T6 | `frontend-dev` | `use-youtube-player.ts`, taken out of `SongPlayer.tsx`; `youtube.ts` | T5 | Existing `song-player` tests pass unedited |
| T7 | `frontend-dev` | `use-unsaved-warning.ts` | T1 | Hook tests pass |
| T8 | `frontend-dev` | Paste page, `PasteSongFlow`, `PasteSongDetails`, `LyricsSync`, link in `NewSongContent.tsx` | T2, T4, T6, T7 | Component tests for AC2-AC8, AC10 and AC12 pass |
| T9 | `qa-engineer` | `tests/e2e/songs-paste.spec.ts` with the fake YouTube player; full suite; one real run in `next dev` with an invented lyric, reading the terminal | T8 | All green; no lyric in the terminal |
| T10 | `backend-dev` | `docs/architecture.md`, `lyrics-and-youtube` skill | T8 | Docs match the code |

T2 and T3 can run in parallel. T5 to T7 can run while T4 is being built. `/review-story` includes `security-review` (new admin
actions) and a `licensing-guardian` check of P1-P12.

### 9. Test strategy

| AC | Level | Where |
|----|-------|-------|
| AC1 | integration, e2e | `tests/integration/songs-paste.test.ts` (save → fake Gemini → published → mined, with origin); `tests/e2e/songs-paste.spec.ts` (paste → tap → save → progress page) |
| AC2 | unit, component | `tests/unit/tap-sync.test.ts`; `tests/component/paste-song.test.tsx` |
| AC3 | unit, component, e2e | Same files; includes the `T` key and focus in the iframe |
| AC4, AC5, AC6 | unit, component | Same files; AC5 also checks that no action runs before "Guardar" |
| AC7 | unit, integration, component | `tests/unit/songs-paste-input.test.ts` (limits, origin, URL, times); `songs-paste.test.ts`; `paste-song.test.tsx` |
| AC8 | integration, component | `songs-paste.test.ts`: every state, and two saves at once |
| AC9 | integration | `songs-paste.test.ts`: failed and interrupted records, and a late LRCLIB worker |
| AC10 | component, integration | Player error or script failure disables saving; oEmbed refusal stores nothing |
| AC11 | integration, component | `auth-coverage.test.ts`, `songs-paste.test.ts` (no write, no request, no lyric in results or logs), `tests/component/songs-add-pages.test.tsx` |
| AC12 | component, e2e | `tests/component/unsaved-warning.test.tsx`; e2e for link, reload and Back, staying and leaving |
| AC13 | integration | `songs-paste.test.ts`; `song-publish.test.ts` (pull → publish keeps the times and the origin) |
| AC14 | all existing song, card and clip suites | Assertions unchanged; new cases parse today's fixtures with the new schemas |

**Licensing conditions**

| P | Task | Proof |
|---|------|-------|
| P1 closed choice | T3, T4, T8 | `songs-paste-input` refuses any other kind; `paste-song` shows exactly three |
| P2 refused origins | T8 | `paste-song`: help text present, no "Otro" |
| P3 provenance on song and card | T3, T4 | `songs-paste`: all fields on both; URL rules; no request to the origin URL |
| P4 the text is the admin's | T2, T4 | `tap-sync` and `songs-paste`: stored English equals the pasted lines |
| P5 credit | T5 | `song-player` and `clip-player`: site, booklet, by ear, and LRCLIB unchanged |
| P6 private storage | T2, T4, T9 | Log capture; `repo-hygiene` checks the logging setting; invented lyrics only; no request to LRCLIB |
| P7 Gemini | T4 | `songs-paste`: the request holds the lines only, no title, artist, origin or URL |
| P8 visible player | T8, T9 | e2e at 320 px: at least 200×200, nothing over it; `unsaved-warning`: paused before the dialog |
| P9 controls outside | T8, T9 | `paste-song`: a click on the player is not a tap; e2e: tap button outside the player's box |
| P10 playback | T8 | `paste-song`: no autoplay; pauses when hidden or out of view |
| P11 what is stored | T4 | `songs-paste`: exact fields of the stored record |
| P12 who can see it | T4 | `auth-coverage`; no new way in. A new account for another person needs a licensing review first |

No condition conflicts with a criterion. Three readings to note:
- P1 and P3 make AC7 stricter: "empty lyrics origin" also covers a missing detail or official-site URL.
- For lyrics typed by ear, the origin AC1 asks for is «Letra transcrita de oído»; the optional detail is stored but not shown.
- The save sends the video duration to work out the end of the last line. It is not stored (P11).

### 10. Risks and mitigations

| Risk | Mitigation |
|------|------------|
| Back-button warning depends on how Next.js handles history | e2e in T9, both staying and leaving. If it is unreliable, return to the architect; do not drop AC12 |
| Taps land late (reaction time, player clock precision) | No hidden correction. Preview and redo before saving; the ±0.25 s offset on the song page afterwards |
| A line before an instrumental part lasts until the next line, as AC1 asks. A card from it plays that music too, and a short line can join the one after the break | Accepted for this story. LRCLIB songs avoid it when their file marks the break. Follow-up if it bothers in real use |
| Rows such as `[Coro]` are kept (AC2) and would be translated and highlighted; brackets in the Spanish fail the checks | Help text by the field: one sung line per row, no headings. The lines can be edited before saving |
| A long song uses several of the 20 daily Gemini calls (30 different lines per call, one more if corrected) | Existing cap; the song waits with its reason (AC13) |
| Moving the player code changes the song page | T6 is its own step; existing tests stay unedited |
| Rolling back after pasted songs exist | Older code cannot validate them; see ADR-0018 |

**High-risk items for review:** persisted shape of songs, waiting songs and cards (additive); two new admin-only actions; the
atomic replacement of failed records. Public API: unchanged.

### 11. For the owner at Gate 2
1. Accept or reject **ADR-0018**.
2. **ADR-0006 is still `Proposed`** although songs shipped with S-011. This story depends on it; accept it. ADR-0015 (lyric
   cards), also in use here, is `Proposed` too.
3. Approve this plan.

**Needs licensing review?** Yes; done on 2026-12-29 (`## Licensing`). This plan follows P1-P12.

## Licensing
Verdict by `licensing-guardian`, 2026-12-29: **the story can be built for private v1 under P1–P12; public release BLOCKED.**
Not legal advice. Builds on S-011 (Y1–Y8, L1–L5), S-034 (A1–A8), S-035 (G1–G12) and S-013, which still apply.

| Item | Source | Terms link (checked 2026-12-29) | Conditions | Private v1 | Public release |
| ---- | ------ | ------------------------------- | ---------- | ---------- | -------------- |
| Lyrics from the artist's or publisher's official site | Copyright of authors and publishers | Each site's own terms; the admin checks them | P1–P4 | OK-personal-only, unless that site's terms forbid copying | BLOCKED without a licensed provider or publisher permission |
| Lyrics from a booklet or sheet the owner legally has | Same | None online; follow any licence printed on it | P1–P4 | OK-personal-only | BLOCKED, same reason |
| Lyrics the admin typed by ear | Same (a transcription does not remove the copyright) | None | P1–P4 | OK-personal-only | BLOCKED, same reason |
| Lyrics from a video description, comments or captions | YouTube "Content", which includes text | https://www.youtube.com/t/terms (dated 2023-12-15) | P2 | NEEDS-PERMISSION (YouTube and the rights holder) | NEEDS-PERMISSION |
| Lyrics from a lyrics website whose terms forbid copying | The site and the rights holders | Its own terms | P2 | BLOCKED | BLOCKED |
| Any other origin, or terms unknown | Unknown | None | P2 | NEEDS-PERMISSION | NEEDS-PERMISSION |
| Pasted lines sent to Gemini free tier | Google Gemini API | https://aistudio.google.com/docs/terms (effective 2026-03-23); https://developers.google.com/terms (§5b, modified 2021-11-09) | P7, G1–G12 | NEEDS-PERMISSION, cleared by the owner's risk acceptance of 2026-12-22 (S-035) | BLOCKED |
| Spanish translation of pasted lyrics | Derivative work | S-011 and S-035 verdicts | L5, G6 | OK-personal-only | NEEDS-PERMISSION from each publisher |
| Video on the syncing and preview screens | YouTube IFrame Player API | https://developers.google.com/youtube/terms/required-minimum-functionality ; https://developers.google.com/youtube/terms/developer-policies | P8–P10 | OK | OK if Y1–Y8 hold, plus YouTube Terms link and privacy policy (III.A.1–2) |
| Line start times tapped by the admin | Admin's own work, read from the player's clock | https://developers.google.com/youtube/terms/developer-policies (III.E.4.d, III.E.4.h) | P5, P11 | OK-personal-only | NEEDS-PERMISSION (ask YouTube, or get a clear reading) |

**Why.**
- *Lyrics.* Pasting does not change the S-011 position: the text stays copyrighted, and private single-user study is the
  only basis for keeping it. An origin whose terms forbid copying adds a second problem, so it is refused.
- *Video description.* YouTube's terms bar reproducing "any Content" unless the Service or YouTube and the rights
  holders allow it. Being on the official channel is not permission to copy.
- *Gemini.* The S-035 acceptance covers "copyrighted lyric lines" for private study and names songs added through "the
  browser". Pasted lines are the same kind of data, to the same provider, for the same purpose. **No new owner decision
  is needed** while v1 is private. It does not clear a refused origin (P2).
- *Tapped times.* III.E.4.h forbids using API Data "to create new or derived data or metrics", and III.E.4.d limits
  stored Non-Authorized Data to 30 days. The terms do not say whether the player's current time is API Data. We read the
  taps as the admin's own marks about the lyrics, but that is our reading, so it is not a plain `OK`.

**Conditions**
- **P1 Allowed origins only.** The form offers a closed choice: «Sitio oficial del artista o la editorial», «Cuadernillo o
  partitura que tengo», «La transcribí de oído». Free text alone is not enough; it is the detail for the choice.
- **P2 Refused origins.** No "Otro" option. Help text by the field: «No copies la letra de sitios de letras ni de la
  descripción, los comentarios o los subtítulos de YouTube. Revisa que el sitio oficial permita copiarla.»
- **P3 Provenance stored with the song** and carried to its lyric cards: source (pasted by the admin), origin choice,
  origin detail (site, album or edition; optional when transcribed by ear), URL (required for an official site, `http` or
  `https` only), date added, and license «Copyrighted by its authors and publishers. Personal study use only.» The
  server checks these too. The app never fetches the origin URL.
- **P4 The text is the admin's.** No model, speech recognition or site fetch supplies, completes or corrects lyrics.
- **P5 Credit.** Wherever the LRCLIB credit would show (song page and lyric cards), a pasted song shows instead:
  - Site or booklet: «Letra copiada de: {origen}. Sincronizada a mano en esta app, no por YouTube. Letra © sus autores y
    editores; uso personal de estudio.» `{origen}` is the detail, linked to the URL when there is one.
  - By ear: «Letra transcrita de oído. Sincronizada a mano en esta app, no por YouTube. Letra © sus autores y editores;
    uso personal de estudio.»
  - Unchanged: «Traducción de estudio generada automáticamente (no oficial).» and, under the player, «Video: «título» —
    canal · YouTube» linked to the video. LRCLIB songs keep their credit.
- **P6 Private storage.** Lyrics, translations and cards live only in the private database and gitignored files; never in
  git, logs, error messages, fixtures, screenshots or exports. Tests use invented lines. Nothing goes to LRCLIB.
- **P7 Gemini.** Same path and limits as S-035: opt-in, daily cap, lyric lines only. Never send the origin, URL, title or
  artist. A refused or filtered song waits for the in-session translation.
- **P8 Visible player.** At least 200×200 px and large enough for its controls, on both screens. No line, button, message
  or warning dialog covers any part of it; pause the video while the leave warning is open if they could overlap.
- **P9 Controls outside the player.** The tap button sits outside it. No click, hover or touch on the player counts as a
  tap, and nothing is placed over it to catch the keyboard. Ads, links and branding stay untouched.
- **P10 Playback.** Starts from the admin's action, no autoplay (Y5). It pauses when the tab is hidden or the player leaves
  the view. No download, audio extraction, recording, waveform or replacement audio.
- **P11 What is stored from YouTube.** Only what songs store today (video id, link, title, channel, date). For timing, only
  each line's start and end; no playback logs, tap history or video statistics.
- **P12 Who can see it.** The app stays behind login and only admins add songs. v1 is single-user: `user` accounts are for
  the owner's own testing. Giving another person an account is multi-user use, which ADR-0006 and the S-035 acceptance
  do not cover, so it needs a new licensing review first. This applies to LRCLIB songs as well.

**Before any public or multi-user release, re-evaluate:** a licensed lyrics source or publisher permission for every song
(remove the rest); publisher permission for translations; the translation provider; the tapped times; YouTube Terms link,
privacy policy and 30-day refresh of stored YouTube data; and all terms above again.

**Not verified**
- Genius, AZLyrics and Musixmatch terms could not be opened from here. P2 does not depend on them: a site whose terms are
  unknown is refused too.
- No artist or publisher site was checked, since they differ; the admin checks the one used.
- Google's Prohibited Use Policy, pricing and region pages were not re-read today; the G12 re-check stays due after
  2027-01-18.
- The YouTube policy pages, as fetched, showed no last-updated date.

No permission email is needed for private v1 within P1–P2. For a refused origin, adapt the S-035 draft; nothing was sent.

## Test map
Paths are under `tests/`.

| AC | Test | Status |
|----|------|--------|
| AC1 | integration/songs-paste::"AC1 publishes the tapped lines with … as the origin", "AC1 a mined line…", "AC1 P4 P11…", "AC1 the last line ends with the video…", "AC1 P3 P6…", "AC1 P7…" | green |
| AC1 | unit/tap-sync::"AC1 each line ends…", "AC1 the last line ends with the video…"; unit/songs-paste-input::"AC1 …" (origins, stored shapes) | green |
| AC1 | component/paste-song::"AC1 sends the typed values…", "AC1 sends the pasted text and the times…"; song-player, clip-player::"AC1 …" (P5 credit); songs-add-pages::"AC1 …" | green |
| AC1 | e2e/songs-paste::"AC1-AC6 paste, tap, … publish and study", "AC1 P3 P6 the server asked YouTube only…" | green |
| AC2 | unit/tap-sync::"AC2 …" (rows, keepMatching); component/paste-song::"AC2 …"; e2e/songs-paste::"AC1-AC6…" | green |
| AC3 | unit/tap-sync::"AC3 …"; component/paste-song::"AC3 …" (button, T, Space, focus in the iframe), "P9 AC3…"; e2e/songs-paste::"AC1-AC6…", "AC3 T taps after pressing play inside the video", "P8 P9 at 320 px…", "P8 at 320 px: the first line to tap…" | PASS after the fix (first line at 320 px, see QA) |
| AC4 | unit/tap-sync::"AC4 …"; component/paste-song::"AC4 …"; e2e/songs-paste::"AC1-AC6…" | green |
| AC5 | component/paste-song::"AC5 plays from the start…"; integration/songs-paste::"AC5 AC7 'Continuar' stores nothing…"; e2e/songs-paste::"AC1-AC6…" | green |
| AC6 | unit/tap-sync::"AC3 AC6 ignores a tap…"; integration/songs-paste::"AC6 with times … lines are missing"; component/paste-song::"AC6 …"; e2e/songs-paste::"AC1-AC6…", "AC6 AC8 AC10 a refused save…" | green |
| AC7 | unit/songs-paste-input::"AC7 …"; integration/songs-paste::"AC7 …"; component/paste-song::"AC7 …" | green |
| AC8 | integration/songs-paste::"AC8 …"; component/paste-song::"AC8 …"; e2e/songs-paste::"AC1-AC6…", "AC6 AC8 AC10…" | green |
| AC9 | integration/songs-paste::"AC9 …" | green |
| AC10 | integration/songs-paste::"AC10 …"; component/paste-song::"AC10 …"; e2e/songs-paste::"AC10 a video that cannot be embedded…" | green |
| AC11 | integration/auth-coverage::"AC11 …" and the S-018 manifest; integration/songs-paste::"AC11 …"; component/songs-add-pages::"AC11 …"; unit/repo-hygiene::"AC11 …"; e2e/songs-paste::"AC11 a `user` and a visitor…" | green |
| AC12 | component/unsaved-warning::"AC12 …"; component/paste-song::"AC12 …"; e2e/songs-paste::"AC12 …" (link and logout, reload and another site, Back) | green |
| AC13 | integration/songs-paste::"AC13 …"; integration/song-publish::"AC13 pull and publish…" | green |
| AC14 | all existing suites, assertions unchanged; unit/songs-paste-input::"AC14 …", integration/songs-paste::"AC14 …", component/clip-player::"AC14 …" (regression, green now) | green (regression) |

Licensing: P1-P2 `songs-paste-input`, `paste-song`; P3 `songs-paste`; P4 `tap-sync`, `songs-paste`; P5 `song-player`, `clip-player`; P6 `songs-paste`, `repo-hygiene`; P7 `songs-paste`; P8-P10 `paste-song`, `unsaved-warning` (320 px, pause and focus also in `e2e/songs-paste`); P11 `songs-paste`.

## Handoffs
**qa-engineer, T1 (2026-12-29).** The tests are written and fail because the code is missing. Build to these names
(typed in `tests/helpers/paste.ts`).

- `@/lib/tap-sync`: `lyricLines(text)`, `tap(starts, lineCount, timeMs, durationMs)`, `redoFrom(starts, index)`,
  `rewindTo(startMs)` (ms), `keepMatching(starts, oldLines, newLines)`, `timedLines(lines, starts, durationMs)`.
- Schemas: `PastedOrigin` (`schemas/content`), `PastedSongDetails` (`schemas/songs`). `SongView.credit?: PastedOrigin`,
  absent for LRCLIB.
- Actions `checkPastedSongAction(details)` and `savePastedSongAction(input)`; `lyrics` is the raw pasted text; an empty
  by-ear detail is left out.
- `PasteSongFlow` in `components/songs`, props `check`, `save`, `initialYoutubeUrl?`; after a save it calls
  `router.push` or `replace` with `/songs/new/<id>`. `PasteSongContent({ searchParams })` in `songs/new/paste`.
- `useUnsavedWarning(dirty, onWarn)` in `@/lib/use-unsaved-warning`.
- Labels: «Enlace de YouTube», «Título», «Artista», «Letra en inglés» (help: «Una línea cantada por fila, …»), three
  radios with the P1 texts, «Detalle del origen», «Dirección web …» (official site), button «Continuar».
- Field errors: youtubeUrl «Pega un enlace de YouTube válido»; title «Escribe el título (máximo 200 caracteres)»; artist
  «Escribe el artista (máximo 200 caracteres)»; lyrics «Pega la letra: hasta 200 líneas, 200 caracteres por línea y 10000
  en total»; originKind «Elige de dónde copiaste la letra»; originDetail «Escribe el detalle del origen (máximo 200
  caracteres)»; originUrl «Escribe una dirección que empiece por http:// o https://». Invalid inputs get
  `aria-invalid="true"`.
- Sync screen: region «Sincronizar la letra»; buttons «Marcar línea…», «Deshacer último toque», «Repetir desde la línea
  N», «Escuchar desde el inicio» (seek to 0 and play), «Editar letra», «Guardar»; one `li[data-line]` per line with
  `data-state="timed|next|pending"` and `aria-current="true"` on the line being sung; video host `[data-video]`.
- Missing lines (`role="alert"`): «Falta 1 línea por marcar» / «Faltan N líneas por marcar». A duplicate shows «Esta
  canción ya estaba agregada» with a link (`/songs/<id>` if published, else `/songs/new/<id>`).
- Link on `/songs/new`: «Pegar la letra». Paste page `h1`: «Pegar la letra».
- The credit is one `<p>` whose full text is the P5 sentence.
- Times (`badTimes`, `missingTimes`) are tested through the action in `songs-paste`, not as a unit: the plan names no
  pure function for them.

**frontend-dev, T7 (2026-12-29).** `useUnsavedWarning` is in place (12/12 component tests). For T8: the flow's own forms
need `data-keeps-work` or their submit asks to leave; after a save use `router.replace`; `router.push` calls made in
code are not guarded. For T9 (real browser only): Back staying twice and leaving, one confirmation on reload and on
leaving to another site, and Back after a save.

**backend-dev, T2-T4 (2026-12-29).** Tap logic, both origins and the two actions are in place.
Types for T8 are in `schemas/songs`: `PastedSongInput`, `PastedField`, `PASTED_LIMITS`, `CheckPastedSongResult`,
`SavePastedSongResult`. `timedLines` returns only the lines that have a time. `tap` ignores a time at or past
`durationMs`, so pass the real video length (not 0). `savePastedSongAction` answers `missingTimes` before `badTimes`.
`repo-hygiene` stays red until `songs/new/paste/page.tsx` exists.

**frontend-dev, T5, T6, T8 (2026-12-29).** Credit, shared player hook (`lib/use-youtube-player.ts`) and the paste screen
are in place; 866 component and unit tests, `tsc`, ESLint and `next build` pass; no browser run yet. The YouTube logic is
now shared by `SongPlayer` and `LyricsSync` (`ClipPlayer` keeps its own). For T9: sticky video height and the followed
line at 320 px, `T` after pressing play inside the video, pause on hidden tab and out of view, lyrics gone after leaving
and coming back, and an expired session during «Guardar». Still open for the PR: `docs/architecture.md` and the
`lyrics-and-youtube` skill.

## Review
**`code-reviewer`, round 1 (2026-12-29): CHANGES_REQUESTED.** Fixed, each with a test that failed before the fix:
1. major: the fields could be edited while «Continuar» waited, so the save could send other lyrics or another video than
   the synced ones. The fields are now frozen meanwhile.
2. major: saving after «Editar letra» without playing sent a duration of 0 and blamed the taps. The last known duration of
   the video is kept, and a tap before it is known asks to play the video first.
3. minor: a song published while YouTube answers is now a duplicate. A gap of milliseconds before the write is accepted:
   a published song is never overwritten.
4. minor: holding Enter on the tap button no longer marks several lines.
5. minor: after a reload the leave warning uses its history entry again instead of adding another.
6. nit: `formatClock` replaces a local copy. A test for clearing an old translation reason was also added.

**`code-reviewer`, round 2: APPROVE** (fixes read, no blocking regressions).

**`licensing-guardian`: PASS for private v1**, P1-P12 met in the code. The owner checks that an official site allows copying
(P2) and asks for a new review before giving another person an account (P12). Public release stays BLOCKED.

**Security (orchestrator, manual pass; the `security-review` skill was not run):** no findings. Both actions check the admin
role first; the origin URL is http(s) only, shown as a link and never requested; no lyrics in results, logs or browser storage.

**Follow-ups (not blocking):**
- After a refused «Continuar», move the keyboard focus to the notice.
- Before a public release, add the «Video: … · YouTube» line to the sync screen.
- The highlight loop is repeated in `LyricsSync` and `SongPlayer`.

## QA
(qa-engineer, T9, 2026-12-29) **First verdict: FAIL**, one bug (AC3 on a 320 px screen). Everything else passed.

**Final result (orchestrator, 2026-12-29, after the bug and review fixes): PASS.** Vitest 72 files, 1451 passed; Playwright 81
passed, 1 skipped; `next build` and `tsc` ok; ESLint 0 errors, 2 warnings in files this story does not change.

**Runs** (S-047 merged): Vitest 72 files, 1444 tests passed; `next build` ok; Playwright 80 passed, 1 failed (the bug),
1 skipped; `tsc` and ESLint on `tests` clean (ESLint on the repo: 0 errors, 2 warnings in files this story does not change). In one earlier run of
`songs-paste` alone the admin sign-in setup timed out once; it passed on every rerun.

**Bug: at 320x640 the line to tap is not visible when the sync screen opens.** Steps: paste 10 lines on a phone-sized
window and press «Continuar». The page keeps the scroll of the details form: the sticky video and buttons cover lines
1 to 8, and the screen shows the last lines under «Marcar línea 1» (line 1 measured at y -69 to -1, free space 422 to
640). After the first tap the page follows correctly. At 1280 px the same kept scroll hides the heading and the help
text. Failing test: `songs-paste.spec` "P8 at 320 px: the first line to tap can be seen when the screen opens".
Scrolling to the top alone would not fix 320 px (heading and help push line 1 below the fold): the screen should bring
the next line just under the sticky block, as it does while following.

**`next dev` run** (memory database, faked YouTube, invented lyric): check and save ran; the terminal shows the two
`POST /songs/new/paste` lines and `[songs-paste] DEVDEVDEV01 attempt 1: pendingTranslation`, with no lyric and no title.

**Seen, not from this story:** the server prints «Route "/": Next.js encountered the unstable value `new Date()` while
prerendering» (`src/server/auth/session.ts:33`, S-018) in `next dev` and in the e2e run. Not checked on `main`.

**After the fix (orchestrator, 2026-12-29): the bug is fixed.** `LyricsSync` opens at the top of the page and, when the
next line does not fit there, brings it just under the video. Full Vitest: 1444 passed. Full Playwright: 81 passed, 1
skipped. `next build`, `tsc`: ok. ESLint on the changed files: no errors. Checked in a new screenshot at 320 px. The
`new Date()` message also appears in the S-047 branch, which has no S-046 code, so it is not from this story.

Risk: items 1 (stored shape of songs and cards, additive), 2 (two admin-only actions) and 4 (atomic replacement of
failed records). `/review-story` covers them, with `security-review` and the P1-P12 check.

**Still needs a manual check with real YouTube and real browsers** (the e2e fake cannot prove these):
- `T` after pressing play inside the real player (proven with a cross-origin stand-in frame).
- The browser's own Back button and leaving on a phone (tests use `history.back()`; iOS Safari may not warn on close).
- Real tab switch and backgrounding a phone (hidden tab and out of view were simulated).
- Videos that refuse embedding, ads, and tap accuracy (ADR-0018: 90% of lines within 500 ms).

