# Product Vision

## Problem
A Spanish-speaking adult at CEFR A1–A2 wants to acquire English through content that is
personally meaningful (the Bible and worship music) instead of generic textbook dialogs.
Existing tools are either Bible readers (no learning loop) or language tools (no Bible content,
no faithful Spanish mirror of a *simple* English text).

## Target user (v1)
- One user: the owner. Native Spanish speaker, A1–A2 English, uses the app daily on web (desktop + mobile browser).
- Free, non-commercial, open-source code. v1 is private and single-user; a free public release is planned later. Multi-user is **out of scope** for v1 but the data model must not prevent it.
- Content (Bible text, audio, lyrics, translations) is never part of the repository.

## Value proposition
"Listen to the Word in simple English, understand every sentence through a faithful Spanish
mirror, and repeat it until you understand it by ear alone."

## Core experiences
1. **Synchronized Reader (input mode)** — pick a chapter of a simple-English Bible; audio plays;
   the current verse is highlighted in English with its Spanish translation beside/below it.
   Controls: play/pause, previous/next verse, repeat verse (loop), speed 0.75×–1.0×, toggle ES, toggle EN.
2. **Sentence mining** — one tap adds the current verse (or song line) to the learning deck.
3. **Review session (SRS)** — due cards are reviewed with the 3-stage fading ladder
   (audio+EN+ES → audio+EN → audio only), audio-first, self-graded, scheduled by FSRS.
4. **Songs** — the user pastes a YouTube URL (starting with TAYA, then Hillsong); the video is
   embedded and its lyrics are shown line-synchronized in EN + ES; lines can be mined into the deck.
5. **Progress** — cards per stage, streak, minutes listened, verses known by ear (stage 3 mastered).

## Success metrics (personal)
- Daily review completed ≥ 5 days/week.
- ≥ 300 verses/lines reaching Stage 3 in 6 months.
- Owner can understand a new simple-English chapter by ear with ≥ 70% comprehension (self-assessed) after 6 months.

## Scope
### In (v1 / MVP)
- One simple-English Bible version with audio of the *same* text (decided in ADR-0003 after spike S-000).
- Verse-level synchronization.
- Faithful Spanish translation of that English text, generated once and cached.
- Deck, FSRS scheduling, 3-stage ladder.
- Songs via YouTube embed + synced lyrics (line level).

### Out (for now)
- Word-level karaoke highlighting, pronunciation scoring, speech recognition.
- Multi-user accounts, social features, payments.
- Native mobile apps (responsive web only; PWA later).
- Downloading or re-hosting YouTube audio/video.

## Constraints
- Respect all content licenses (YouVersion Platform terms are free for non-commercial use; publisher rights apply per version).
- Solo developer: favor simple, boring infrastructure.
- Content is static and small: precompute (align, translate) offline in the pipeline; the app serves cached data.

## Roadmap (indicative)
1. **Foundations** — spike content sources, scaffold, pipeline for one chapter (John 1).
2. **Reader** — synchronized bilingual playback.
3. **Learn** — deck + review session + ladder.
4. **Songs** — YouTube + synced lyrics + mining.
5. **Scale content** — whole Gospel of John, Psalms, then more books; progress dashboard.
