---
name: lyrics-and-youtube
description: Rules for adding songs by YouTube URL, embedding with the YouTube IFrame Player API, fetching line-synced lyrics from LRCLIB, offsets, chorus dedup and lyric cards. Use for any songs feature work (pipeline or web).
---

# Songs: YouTube + synced lyrics

Source of truth: ADR-0006, ADR-0018 (pasted lyrics).

## Adding a song
1. Validate URL: hosts `youtube.com`, `www.youtube.com`, `m.youtube.com`, `youtu.be` only; extract the 11-char video ID; reject anything else (no SSRF).
2. Metadata: title/artist from the owner's input or oEmbed (`https://www.youtube.com/oembed?url=...&format=json`); duration from the player at first load if not known.
3. Lyrics: LRCLIB `GET https://lrclib.net/api/get?artist_name=&track_name=&duration=` (fallback `/api/search`). Prefer `syncedLyrics` (LRC). Store raw response + provenance. Set a descriptive User-Agent.
4. Parse LRC `[mm:ss.xx] text` → `lyric_line(idx, start_ms, end_ms=next.start_ms, text_en)`; drop empty lines; last line end = start + 4 s or duration.
5. No synced lyrics → an admin pastes them at `/songs/new/paste` and taps when each line starts (S-046, ADR-0018). Origins: official site whose terms allow copying, booklet, or typed by ear. Never lyrics sites that forbid copying, nor YouTube text (description, comments, captions). Nothing is stored until every line has a time.
6. Translate lines (faithful-translation skill, with song context).

## Playback (web)
- Load IFrame API once; `new YT.Player(el, {videoId, playerVars: {playsinline: 1, rel: 0}})`.
- Sync loop with `requestAnimationFrame`: `t = player.getCurrentTime()*1000 + song.offset_ms`; binary-search current line.
- Offset control: ±250 ms and ±5 s buttons, no limit (S-047), persisted per song.
- Lyric card clip: `seekTo(start/1000, true)`, play, pause when `t >= end + 250`.
- Player stays visible (can be small) — never hidden or zero-sized.
- If `onError` (video unavailable) → show text-only fallback and flag the song.

## Cards from songs
- Merge lines with < 4 words into the next line (same timing span).
- Dedup cards by normalized text across the song (chorus repeats → one card; keep first occurrence's timing).

## Tests
- URL validation table, LRC parser (fixtures with metadata tags `[ar:]`, blank lines, multiple timestamps per line), merge/dedup logic, current-line search.
- Web: mock `YT.Player` with fake time source.
