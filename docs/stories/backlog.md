# Backlog

Priority top → bottom. Only `S-000` is written in full; the others are seeds that
`/new-story` will turn into full stories when their turn comes.

## Epic 0 — Foundations
| ID | Title | Type | Status |
|----|-------|------|--------|
| S-000 | Spike: validate Bible version, audio source, timings and licenses | spike | done |
| S-001 | Scaffold Next.js app + MongoDB Atlas connection + content scripts folder, local run, CI | chore | done |
| S-002 | Ingest John 1 text (chosen version) with provenance | feature | done |
| S-003 | Ingest John 1 audio location (ADR: provider URL vs object storage) + verse timings | feature | done |
| S-004 | Spanish mirror translation of John 1 with phrase pairs | feature | done |

## Epic 1 — Reader (input)
| ID | Title | Type | Status |
|----|-------|------|--------|
| S-005 | Reader: play John 1 with EN verse highlight, prev/next, repeat verse, speed | feature | done |
| S-006 | Reader: ES line toggle, EN toggle, phrase-pair highlight | feature | done |
| S-007 | Mine a verse into the deck from the Reader | feature | done |

## Epic 2 — Learn (SRS)
| ID | Title | Type | Status |
|----|-------|------|--------|
| S-008 | Scheduler module: FSRS + stage ladder (pure, fully tested) | feature | done |
| S-009 | Review session UI: stage 1–3 cards, grading, daily queue | feature | done |
| S-019 | John 2 to 6, and repeats that never touch the next verse | feature | done |
| S-020 | John 7 to 15 | feature | done |
| S-021 | John 16 to 21: the Gospel complete | feature | done |
| S-022 | Dashboard layout with a sidebar | feature | done |
| S-023 | One command per book, with the Claude API translating | feature | done |
| S-027 | Romans 1 to 6 (and a recognizer retry for impossible Whisper output) | feature | done |
| S-033 | Seek bar for Bible chapters (jump anywhere, text stays in sync) | feature | done |
| S-010 | Listening drill mode (auto-advance, no grading) | feature | in-review |

## Epic 3 — Songs
| ID | Title | Type | Status |
|----|-------|------|--------|
| S-011 | Songs: YouTube embed, LRCLIB synced lyrics, Spanish lines, offset (four TAYA songs) | feature | done |
| S-012 | Merged into S-011 | feature | merged |
| S-013 | Mine lyric lines into the deck (merge short lines, dedup chorus) | feature | in-review |
| S-034 | Songs ingestion API: add a song with one authenticated request (`POST /api/songs`, status endpoint, `pendingTranslation`, in-session translation publishes) | feature | done |
| S-035 | Songs API: automatic EN→ES translation with Gemini free tier (`Translator` port, fallback to `pendingTranslation`). Needs `licensing-guardian` verdict on sending lyrics to Google, billing never linked | feature | done |
| S-036 | Songs API: find the LRCLIB entry by title and artist when no `lrclibId` is sent | feature | in-review |
| S-037 | Remember the LRCLIB `Retry-After` wait across processes (CLI and dev server); required before public release or automated ingestion | chore | done |
| S-038 | Songs: add a song from the browser (YouTube link + LRCLIB entry) and follow it through ingestion and translation to published; token never reaches the browser | feature | done |
| S-039 | Songs translator: honest wait labels (503 reads `translatorUnavailable`) and log wording, S-035 follow-up | chore | in-review |
| S-040 | Songs sidebar menu grouped by artist (artist -> songs submenu, normalized names, no API change) | feature | done |
| S-046 | Songs: add a song by pasting its lyrics and syncing them by hand (for songs LRCLIB does not have; admins only) | feature | in-review |
| S-047 | Songs: move the lyrics by any amount (no ±10 s limit), with 5 s buttons | feature | in-review |

## Epic 4 — Scale & polish
| ID | Title | Type | Status |
|----|-------|------|--------|
| S-024 | Chapter audio plays without local files (remote fallback to openbible, prepares deploy) | feature | done |
| S-014 | Pipeline: full Gospel of John + Psalms batch run with reports | feature | in-review |
| S-015 | Timing correction UI (nudge verse boundaries) | feature | in-review |
| S-016 | Translation review/fix UI | feature | in-review |
| S-017 | Progress dashboard (cards per stage, streak, minutes listened) | feature | in-review |
| S-018 | Login and admin role: every page, route and action requires a session; only admins add songs (replaces ADR-0013 flag). Slice 1; registration of basic users, per-user decks and deploy/hosting ADR are later stories. Public access still needs S-024 licensing C4 (self-host the aligned mp3s or get OpenBible's OK) | feature | in-review |
| S-025 | Review session audio: replace `preload="auto"` so each card does not pull a whole chapter mp3 from openbible.com (S-024 licensing C2) | chore | in-review |
| S-026 | Acts 1 to 6 | feature | done |
| S-028 | Acts 7 to 10 | feature | done |
| S-029 | Acts 11 to 14 | feature | in-review |
| S-030 | Acts 15 to 21 | feature | done |
| S-031 | Acts 22 to 28 | feature | done |
| S-032 | Romans 7 to 16 | feature | done |
| S-041 | Bible by testament in the menu and home page; 1 Corinthians to Colossians | feature | in-review |
| S-042 | 1 Thessalonians to Revelation: the rest of the letters, and Revelation | feature | in-review |
| S-043 | Matthew, Mark and Luke | feature | in-review |
| S-044 | Genesis to 2 Chronicles, faster recognition, and text that follows the recording | feature | in-review |
| S-045 | Ezra to Esther, Job, Proverbs to Hosea | feature | in-review |
| S-048 | Joel to Malachi: the Bible is complete | feature | in-review |
| S-049 | Session: read the clock only for a real request (Next prerender error in the app layout) | bug | in-review |

## Done
(empty)
