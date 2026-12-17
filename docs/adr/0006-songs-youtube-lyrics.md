# ADR-0006: Songs via embedded YouTube + synced lyrics

- **Status:** Proposed
- **Date:** 2026-12-16
- **Deciders:** Owner, proposed by `architect` + `licensing-guardian`

## Context
Owner wants to add songs by YouTube URL (starting with TAYA, then Hillsong) and read lyrics in sync,
in English and Spanish, and mine lines into the deck. Song recordings and lyrics are copyrighted.

## Decision (proposed)
- **Playback:** YouTube IFrame Player API embed only. Never download, extract or re-host audio/video. Sync uses `getCurrentTime()`; review clips use `seekTo(start)` + stop at `end`.
- **Lyrics:** fetch line-synced LRC from **LRCLIB** (free, no API key) by artist/title/duration. If unavailable, the owner pastes lyrics manually and syncs lines with a tap tool (C in ADR-0005).
- **Offset:** official videos may have intros; store a per-song `offset_ms` adjustable in the UI.
- **Translation:** same pipeline as ADR-0004 (song context passed to the LLM).
- **Licensing:** personal, private use only. Lyrics are stored in the private DB and never exposed publicly; the app must be behind auth before any deployment reachable from the internet. `licensing-guardian` must re-evaluate before any public/multi-user release (would require a licensed lyrics provider).

## Consequences
- Card audio for lyric cards depends on YouTube availability (video removed → card falls back to text-only, flagged).
- Respect YouTube API Terms (visible player, no hidden playback for audio-only, no ad blocking).
  Note: "audio-only" stage 3 for lyric cards must keep the player visible (can be small/dimmed), not hidden.

## Verification
Add one TAYA song by URL; ≥ 90% of lines highlight within ±500 ms after offset adjustment.
