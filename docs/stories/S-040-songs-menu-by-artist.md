---
id: S-040
title: Songs sidebar menu grouped by artist
type: feature
status: done
size: S
epic: Songs
depends_on: [S-022, S-034]
adrs: []
needs: []
created_at: 2026-12-19
closed_at: 2026-12-28
---

# S-040 — Songs sidebar menu grouped by artist

## User story

Como estudiante, I want the "Canciones" section of the sidebar to list artists, each opening its own songs, so that the menu stays easy to scan as songs from more artists are added.

## Context

The sidebar has two top sections, Biblia and Canciones. Biblia already nests book -> chapters and marks the branch that contains the current page. Canciones is a flat list of song titles. Today every song is by TAYA, but the ingestion API (S-034) already stores an artist per song (`request.artist ?? LRCLIB artistName`; the optional `artist` field in the request lets the owner set it, e.g. for collaborations), and `Song` requires `artist`. The menu data (`SongLink`: `{title, href}`) currently drops it.

Decisions taken with the owner:

- No API or ingestion change. The data already carries the artist.
- Songs are grouped by a normalized artist name (case-insensitive, trimmed, collapsed whitespace), so "TAYA" and "Taya" are one group. The display name comes from the songs themselves.
- Collaborations ("TAYA & X") are handled by the owner passing `artist` in the API; splitting names is out of scope.

This is navigation only: no card, stage or scheduling behavior is touched, so `learning-designer` is not needed.

## Acceptance criteria

AC1 — Artists replace the flat song list
Given published songs by one or more artists
When the learner opens the "Canciones" section of the sidebar
Then the list shows one entry per artist (not one per song), and no song title is visible until an artist is opened.

AC2 — Artist opens its songs
Given the "Canciones" section is open
When the learner activates an artist entry
Then that artist's songs are listed beneath it, each linking to its song page, and activating the artist again collapses them.

AC3 — Names are normalized for grouping
Given songs whose artist differs only by letter case, leading/trailing spaces or repeated inner spaces (e.g. "TAYA", "Taya", " taya ")
When the menu is built
Then they appear under a single artist entry, shown with one display name taken from the songs (assumption: the name of the first song in the stable order, see AC5).

AC4 — A new artist appears automatically
Given a song by an artist not yet in the menu is published (for example through the ingestion API)
When the learner reloads the app
Then a new artist entry with that song appears, with no code, config or API change.

AC5 — Ordering (assumption, to confirm)
Given several artists and songs
When the menu is shown
Then artists are sorted alphabetically (case-insensitive) and each artist's songs are sorted alphabetically by title, and the order is the same on every load.

AC6 — Current song is highlighted and its artist is open
Given the learner is on a song page
When the sidebar renders
Then the artist containing that song is expanded, the song link has `aria-current="page"`, and the artist entry is marked as containing the current page in the same way the Biblia book containing the current chapter is.

AC7 — Other pages leave artists collapsed
Given the learner is on a page that is not a song (e.g. a Bible chapter or the dashboard)
When the sidebar renders
Then no artist is expanded by default.

AC8 — Empty state unchanged (edge)
Given there are no published songs
When the learner opens "Canciones"
Then the same empty-state message as today is shown and no artist entries appear.

AC9 — Load failure unchanged (edge)
Given the song list cannot be loaded
When the sidebar renders
Then the same failure behavior as today applies (the section shows its existing error/empty treatment), the rest of the sidebar, including Biblia, keeps working, and no error is thrown to the page.

AC10 — Song without a usable artist (edge)
Given a song whose artist is empty or only whitespace
When the menu is built
Then the song is not lost: it is listed under a single fallback group (assumption: "Otros artistas", shown last) instead of creating a blank artist entry.

AC11 — Mobile menu parity
Given a narrow viewport where the sidebar is replaced by the mobile menu
When the learner opens "Canciones"
Then the same artist -> songs structure, ordering, expansion of the current song's artist and `aria-current` apply, and choosing a song navigates and closes the menu as it does today.

AC12 — Keyboard and screen-reader access
Given the learner uses only the keyboard or a screen reader
When moving through the "Canciones" section
Then each artist entry is a focusable control that toggles with Enter/Space, exposes its expanded/collapsed state (`aria-expanded`) and controls its song list, songs are reachable by Tab only when expanded, and focus order follows the visual order.

AC13 — Existing navigation unaffected
Given the Biblia section and all song page URLs
When this story ships
Then Biblia behaves exactly as before and every existing song URL still works.

## Out of scope

- Splitting collaborations ("TAYA & X") into several artists; the owner sets `artist` in the API instead.
- Artist pages, artist images, song counts or search/filter in the menu.
- Any change to the ingestion API, the `artist` field, stored data or the `Song` schema.
- Editing or merging artist names from the UI.
- Remembering which artists the learner expanded across visits.
- Any change to Bible navigation, the song player, cards or review.

## Open questions

Resolved at Gate 1 (2026-12-19): the owner approved the story with every assumption as written.

- Ordering: alphabetical artists and songs (AC5).
- Fallback group label for songs without an artist: "Otros artistas" (AC10).
- A single artist starts collapsed like any other (AC7).
- Display name when spellings differ: the first in stable order (AC3).
- Several artists may be open at once, like books in Biblia.

## Plan

(architect, 2026-12-19) — approved by the owner at Gate 2 (2026-12-19); the home page keeps its flat song list.

Navigation-only change. The artist is already stored and already projected by `listSongs()`
(`src/server/repositories/songs.ts:5`); it is dropped in `listSongLinks`
(`src/server/services/songs/index.ts:12`). The plan carries it one step further, groups on the
server with a pure function (same pattern as `groupByBook` in `src/lib/library.ts`), and leaves
the client component render-only. No API, ingestion, schema-at-rest, index or dependency change,
so **no ADR**.

### 1. Impacted areas

- `src/schemas/content.ts` — `SongLink` gains `artist`; new type `ArtistSongs`.
- `src/lib/song-menu.ts` (new) — pure `groupSongsByArtist()`: normalize, group, sort, fallback.
- `src/server/services/songs/index.ts` — `listSongLinks` keeps `artist`; new cached `listSongMenu`.
- `src/app/layout.tsx` — the menu loads `listSongMenu` instead of `listSongLinks`.
- `src/components/nav/Sidebar.tsx` — `SongList` renders artist toggles with nested songs;
  `Props.songs` becomes `Promise<ArtistSongs[] | null>`. `MobileMenu` reuses `SidebarNav`, so
  parity (AC11) comes for free.
- `src/i18n/es.ts` — `nav.otherArtists: "Otros artistas"`.
- Not touched: `src/app/page.tsx` (home keeps its flat song list; it ignores the new `artist`
  field), repositories, `scripts/`, the ingestion API, Biblia (`BookList`, `Section`).
- `docs/architecture.md` line 57: "sidebar with reviews, Bible books and songs grouped by artist".

### 2. Document model changes

None. No collection, field, Zod schema, index or backfill change. `listSongs()` already projects
`{_id, title, artist}` and is already covered by the existing query path (published songs only,
see `songs-hidden.test.ts`).

### 3. Contract changes (TypeScript types; these are not request inputs, so no Zod)

```ts
// src/schemas/content.ts
export type SongLink = { title: string; artist: string; href: string };
/** One sidebar entry. `name` null = the fallback group ("Otros artistas"), always last. */
export type ArtistSongs = { key: string; name: string | null; songs: SongLink[] };

// src/lib/song-menu.ts (pure, no server-only, no i18n import)
export function normalizeArtist(artist: string): string; // trim, collapse \s+ to " ", lowercase ("en")
export function groupSongsByArtist(songs: SongLink[]): ArtistSongs[];

// src/server/services/songs/index.ts
export const listSongLinks = cache(async (): Promise<SongLink[]> => …); // + artist
export const listSongMenu = cache(async (): Promise<ArtistSongs[]> =>
  groupSongsByArtist(await listSongLinks()));
```

Rules of `groupSongsByArtist` (all decided at Gate 1):

- Group key = `normalizeArtist(artist)`; empty key → the fallback group (`key: ""`, `name: null`) (AC3, AC10).
- Songs in a group sorted by title with `Intl.Collator("en", { sensitivity: "base" })`, tie-break by
  `href`, so the order does not depend on the database order (AC5).
- Display `name` = the raw-but-trimmed, whitespace-collapsed `artist` of the first song in that
  sorted order (AC3).
- Groups sorted by `name` with the same collator, tie-break by `key`; fallback group last (AC5, AC10).
- `[]` in → `[]` out (AC8). No route handler or server action changes.

UI contract (`SongList` in `Sidebar.tsx`):

- `songs === null` → `es.nav.songsFailed`; `[]` → `es.nav.noSongs` (unchanged, AC8/AC9).
- One `<li>` per group with a `<button type="button" aria-expanded aria-controls={id}>` showing
  `name ?? es.nav.otherArtists`, chevron like `Section`. The controlled `<ul id={id}>` is always
  in the DOM; its song links render only while open, so they are not tabbable when collapsed (AC12).
- Each song link keeps `aria-current={currentPage(pathname, href)}` (AC6).
- `current = group.songs.some(s => s.href === pathname)`; the artist button gets
  `aria-current={current ? "true" : undefined}`, same marker the Biblia book uses (AC6).
- Open state is per artist (`useState(current)`), several may be open (Gate 1). When `current`
  flips from false to true after a client navigation, open it (adjust-state-during-render with a
  `prevCurrent` state, no `useEffect`), so the newly current artist expands (AC6). Nothing opens on
  non-song pages (AC7). Collapsing by the learner is respected until the current song changes.
- The artist button is not an `<a>`, so `MobileMenu`'s close-on-link logic is unaffected: toggling
  an artist keeps the dialog open; choosing a song closes it (AC11).
- "Agregar canción" stays after the list, unchanged.

### 4. Storage impact

Zero. No writes, no new data, no binaries. Read path unchanged (same projection, same query).

### 5. Task list

| #   | Owner        | Task                                                                                                                                                                                                                                                                                                                                                                                                                      | Depends on | Done when                                                                                     |
| --- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | --------------------------------------------------------------------------------------------- |
| T1  | qa-engineer  | Write failing tests first: `tests/unit/song-menu.test.ts` (AC1, AC3, AC4, AC5, AC8, AC10); rewrite the song cases in `tests/component/sidebar.test.tsx` to the grouped props and add AC1/AC2/AC6/AC7/AC9/AC11/AC12 cases; integration case for `listSongMenu` (AC4); update e2e `tests/e2e/songs.spec.ts` (the two tests that click/see "Test Song" in the nav must first open "Test Artist") and add one e2e for AC2/AC6 | —          | Tests compile and fail for the right reason (RED)                                             |
| T2  | backend-dev  | `SongLink.artist`, `ArtistSongs` type, `src/lib/song-menu.ts`, `listSongLinks` + `listSongMenu`, `layout.tsx` switch, `es.nav.otherArtists`                                                                                                                                                                                                                                                                               | T1         | Unit + integration tests green; `pnpm typecheck` green except the Sidebar props (fixed in T3) |
| T3  | frontend-dev | `SongList` artist toggles in `Sidebar.tsx` per the UI contract; `docs/architecture.md` line                                                                                                                                                                                                                                                                                                                               | T2 (types) | Component + e2e tests green; Biblia tests untouched and green                                 |
| T4  | qa-engineer  | Full run: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm e2e`; fill `## QA` and Test map status                                                                                                                                                                                                                                                                                                                        | T3         | All green, Test map statuses set                                                              |

Parallelism: T2 and T3 can run in parallel once T1 lands if frontend-dev codes against the types
in section 3 (T2 adds them first in the same branch). Sequential is fine: the story is size S.

### 6. Test strategy

See `## Test map
Status (QA run 2026-12-19): `pass` = automated test green. Earlier T1 statuses (red, guard, e2e-unrun) are superseded.

| AC   | Test                                                                                                                                                                                                                                           | Status |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| AC1  | unit `tests/unit/song-menu.test.ts::AC1 makes one group per artist, not one per song`; component `tests/component/sidebar.test.tsx::AC1 AC7 lists one collapsed entry per artist on a non-song page, with no song title`                       | pass   |
| AC2  | component `sidebar.test.tsx::AC2 an artist opens its songs...`, `::AC2 several artists may be open at once`; e2e `tests/e2e/songs.spec.ts::a learner opens a song...` (opens "Test Artist" first) and `::AC2 AC6 the sidebar lists artists...` | pass   |
| AC3  | unit `song-menu.test.ts::AC3 groups artists that differ only by case or spaces...`, `::AC3 collapses repeated inner spaces...`                                                                                                                 | pass   |
| AC4  | unit `song-menu.test.ts::AC4 a song by a new artist yields a new group...`; integration `tests/integration/songs.test.ts::AC4 a song by a second artist adds a group with no other change`                                                     | pass   |
| AC5  | unit `song-menu.test.ts::AC5 sorts artists and titles alphabetically...`, `::AC5 breaks title ties by href...`                                                                                                                                 | pass   |
| AC6  | component `sidebar.test.tsx::AC6 on a song page its artist is open and marked...`, `::AC6 opens the artist of the new song after navigating...`; e2e `songs.spec.ts::AC2 AC6 ...`                                                              | pass   |
| AC7  | component `sidebar.test.tsx::AC7 leaves every artist collapsed on a Bible chapter` (and the `/` case in AC1 AC7)                                                                                                                               | pass   |
| AC8  | unit `song-menu.test.ts::AC8 returns no groups when there are no songs`; component `sidebar.test.tsx::AC8 keeps the empty message...` (+ existing "AC4 says there are no songs yet")                                                           | pass   |
| AC9  | component `sidebar.test.tsx::AC9 shows the failure message while Biblia keeps working`; e2e `songs.spec.ts::AC9 a song waiting for its translation...` (now opens the artist first)                                                            | pass   |
| AC10 | unit `song-menu.test.ts::AC10 keeps songs without a usable artist...`; component `sidebar.test.tsx::AC10 shows the fallback group as 'Otros artistas'`                                                                                         | pass   |
| AC11 | component `sidebar.test.tsx` describe "S-040 AC11 phone menu..." (2 cases)                                                                                                                                                                     | pass   |
| AC12 | component `sidebar.test.tsx::AC12 each artist is a button...`, `::AC12 keeps DOM order equal to visual order...`                                                                                                                               | pass   |
| AC13 | existing Biblia cases in `sidebar.test.tsx` and `tests/e2e/navigation.spec.ts`, unchanged                                                                                                                                                      | pass   |

## Handoffs

- T1 (qa-engineer, 2026-12-19): tests written, RED, nothing committed. Fixtures use `Test Artist` (tests/helpers/fixtures.ts). Contract the tests assume: `@/lib/song-menu` exports `normalizeArtist` and `groupSongsByArtist`; `listSongMenu` exported from `@/server/services/songs`; `ArtistSongs` exported from `@/schemas/content`; `SidebarNav`/`MobileMenu` `songs` prop is `Promise<ArtistSongs[] | null>`; the artist button name is the visible name (fallback "Otros artistas"); the artist `<ul>` is always in the DOM (id from `aria-controls`), links only render when open. Display name expectation: first song by title, trimmed and whitespace-collapsed but case kept (e.g. " taya " -> "taya"). Existing failure unrelated to S-040: `tests/unit/repo-hygiene.test.ts` AC10 (.env.example lacks `SONGS_ADD_FROM_BROWSER=`).
- T2 (backend-dev, 2026-12-19): done, nothing committed. `SongLink.artist` and `ArtistSongs` in `src/schemas/content.ts`; pure `normalizeArtist`/`groupSongsByArtist` in `src/lib/song-menu.ts`; `listSongLinks` keeps `artist` and new cached `listSongMenu` in the songs service; `layout.tsx` loads `listSongMenu`; `es.nav.otherArtists`. No contract deviation, no storage/index change. Home page untouched (flat list).
- T3 (frontend-dev, 2026-12-19): done, nothing committed. `SongList` in `src/components/nav/Sidebar.tsx` renders one `ArtistGroup` per artist: a button (`aria-expanded`, `aria-controls`, `aria-current="true"` when it holds the current song) over an always-present `<ul>`; links render only when open. State is local per artist (several open at once); on a pathname change the artist holding the new song opens (state adjusted during render, no effect). Fallback group uses `es.nav.otherArtists`. `MobileMenu` reuses `SidebarNav`; artist buttons are not links so the dialog stays open. `docs/architecture.md` UI line updated.

## Review

**Verdict: APPROVE** (code-reviewer, 2026-12-19, commit cc951cd). Restored by the orchestrator: the
original text was overwritten by a parallel edit of `## QA`.

Checks: song-menu, sidebar and songs integration tests 38/38, typecheck clean, lint clean on touched
files. Grouping, sorting with tie-breaks and the fallback group match the Plan; grouping runs on the
server only (no hydration mismatch); the current song's artist opens on first load and after client
navigation without an effect; artist buttons expose `aria-expanded`, `aria-controls` and
`aria-current`; no golden rule is touched.

Findings (none blocking):

1. minor — branch history: the S-038 merge (`7fea052`) was on this branch but not on `main`.
   Resolved: the owner merged S-038 into `main` (`73a7c6f`), so the diff against `main` holds only S-040.
2. minor — `tests/component/sidebar.test.tsx`: no test for "a closed artist stays closed until the
   current song changes". Fixed: added that case (passes as a regression guard).
3. nit — `src/components/nav/Sidebar.tsx`: a closed artist's list was an empty `<ul>`. Fixed:
   `hidden={!open}`, with a component test (RED observed, then GREEN).
4. nit — AC12 test checks link absence instead of moving focus with `userEvent.tab()`. Not changed:
   links do not exist while closed, so they cannot take focus.

After the fixes: Vitest 819/820 (the one failure is the pre-existing S-038 `repo-hygiene` AC10
`.env.example` test), typecheck and lint clean, Playwright 30 passed / 1 skipped.

## QA

**Verdict: PASS** (qa-engineer, 2026-12-19, branch story/S-040-songs-menu-by-artist)

Runs (Node 24):

- `tsc --noEmit`: clean.
- ESLint: 0 errors, 6 warnings, all pre-existing in untouched files.
- Vitest: 45 files, 818 tests: 817 passed, 1 failed. The failure is the known pre-existing `tests/unit/repo-hygiene.test.ts` "S-038 AC10 .env.example names SONGS_ADD_FROM_BROWSER" (from S-038 on main; unrelated to S-040).
- `next build`: succeeds. Playwright: 30 passed, 1 skipped (`audio-remote.live.spec.ts`, needs `E2E_LIVE=1`, unrelated).

Coverage: AC1-AC13 each have at least one passing automated test (see Test map); no AC is uncovered. AC8/AC9/AC10 are covered at unit and component level, AC11/AC12 at component level, AC2/AC6 also in e2e.

Exploratory notes: nothing risky; navigation-only change with no storage or API impact. Mobile and keyboard behavior is verified by jsdom component tests plus the existing e2e phone/keyboard navigation tests, not by a dedicated real-device run.
