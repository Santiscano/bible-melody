---
id: S-022
title: "Dashboard layout with a sidebar"
type: feature
status: done
size: M
epic: Reader
depends_on: [S-005, S-009]
adrs: [ADR-0008]
needs: []
created_at: 2026-12-17
closed_at: 2026-12-28
approval: "Requested by the owner on 2026-12-17: dashboard design with a left sidebar, a hamburger menu on phones, Bible with one entry per book, Songs with one entry per song"
---

# S-022 — Dashboard layout with a sidebar

## User story
As a learner, I want every part of the app in one menu, so that I can move between books, songs and reviews from any page.

## Acceptance criteria
AC1 — Sidebar
Given a wide screen
Then a left sidebar shows Inicio, Repasar, Biblia and Canciones on every page, with the current place marked

AC2 — Submenus
Given published chapters
Then Biblia has one entry per book, which opens the list of its chapters, and Biblia and Canciones can be opened and closed
And a book published later appears without code changes, in the order of the Bible

AC3 — Phone
Given a narrow screen
Then the sidebar is hidden behind a menu button that opens and closes it
And it also closes with Escape, by touching outside, and after choosing a page

AC4 — Songs
Given there are no songs yet
Then Canciones says so

AC5 — Playback
Given a chapter is open
Then the audio controls never cover the sidebar, and keys pressed inside the open phone menu do not control the audio

## Out of scope
- Adding and playing songs (S-011, S-012), progress statistics (S-017).

## Plan
- `src/lib/library.ts` groups published chapters by book (pure). A Server Component loads them; `Sidebar` is a Client Component.
- The phone menu is a native modal `<dialog>`: focus stays inside and Escape works without extra code.
- If the database is down the menu still renders and the page shows the error.
- New page `/bible/[version]/[book]` with the chapters of a book.

## Test map
| AC | Test | Status |
|----|------|--------|
| AC1, AC2, AC4 | `tests/component/sidebar.test.tsx`, `tests/unit/library.test.ts`, `tests/e2e/navigation.spec.ts` | pass |
| AC3, AC5 | `tests/component/sidebar.test.tsx`, `tests/e2e/navigation.spec.ts` | pass |

## Handoffs
### orchestrator — 2026-12-17
- Under 1024 px wide (phones and most tablets in portrait) the menu button replaces the sidebar.
- The chapter being read shows its book's chapters in the sidebar. The list of books refreshes when the page is reloaded.
- Home now shows one card per book; chapters moved to the page of the book.

## Review
### code-reviewer (2026-12-17): CHANGES_REQUESTED
- Fixed (major): the keyboard focus outline could not be seen on the current menu item.
- Fixed, with tests: the phone menu closes when going back; its button stays on screen; the rest of the menu does not wait for the books; a closed Biblia marks the current place; link to skip the menu; error and empty states.
- Fixed: one query per page instead of up to three; unknown books go last; architecture document.
- Not done: two versions of the Bible would show two entries with the same name. Decide it when a second version is added.
- The fixes were not reviewed again.
