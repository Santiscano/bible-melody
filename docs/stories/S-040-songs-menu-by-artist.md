---
id: S-040
title: Songs sidebar menu grouped by artist
type: feature
status: approved
size: S
epic: Songs
depends_on: [S-022, S-034]
adrs: []
needs: []
created_at: 2026-12-19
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
(architect)

## Licensing
(licensing-guardian) Not needed: no new content source.

## Test map
| AC | Test | Status |
|----|------|--------|

## Handoffs

## Review
(code-reviewer)

## QA
(qa-engineer)
