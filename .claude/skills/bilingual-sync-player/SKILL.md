---
name: bilingual-sync-player
description: UI and behavior spec for the Language Reactor-style synchronized reader (Bible chapters and songs) and the stage-aware review card in Next.js — highlight logic, controls, keyboard shortcuts, accessibility. Use for any Reader, player or review-card UI work.
---

# Bilingual synchronized player

## Reader layout (mobile-first)
- Top: chapter title + version + attribution link.
- Center: scrolling list of verses; each verse block = EN line (large) + ES line (smaller, muted). Current verse highlighted and auto-scrolled into view (respect `prefers-reduced-motion`).
- Bottom bar: ⏮ verse · ▶/⏸ · ⏭ verse · 🔁 repeat verse · speed (0.75/0.9/1.0) · EN toggle · ES toggle · ➕ add to deck.
- Desktop: side-by-side EN | ES columns allowed ≥ 1024 px.

## Sync logic
- Source of time: `audio.currentTime` (Bible) or `player.getCurrentTime()` (songs), sampled in `requestAnimationFrame`.
- Current index via binary search over sorted `start_ms`; hysteresis 50 ms to avoid flicker.
- Repeat verse: when `t >= end_ms + 250`, seek to `start_ms − 150` (max N loops, default ∞ until toggled).
- Click on a verse → seek to its start and play.
- Phrase pairs (optional): hovering/tapping an EN chunk highlights its ES chunk.

## Keyboard
Space play/pause · ←/→ prev/next verse · R repeat · E toggle EN · S toggle ES · A add to deck · 1–4 grade (review).

## Review card component
Props: `card`, `stage`, `onGrade(rating, hintUsed)`. Behavior per `srs-stage-ladder` skill:
- Autoplay clip on mount (handle autoplay block: show big ▶ button).
- Stage 2: "Ver traducción" button sets `hintUsed=true` if pressed before reveal.
- Stage 3: only audio controls + "Mostrar texto" (reveal).
- After reveal: four buttons "Otra vez / Difícil / Bien / Fácil" with next-interval preview.

## Accessibility
`aria-live="polite"` region announcing the current verse (EN) when playing with screen reader mode; all controls labeled in Spanish; focus visible; contrast AA.

## Spanish UI copy (examples)
"Reproducir", "Pausa", "Repetir versículo", "Agregar al mazo", "Mostrar texto", "Ver traducción", "Repasos de hoy", "¡Terminaste por hoy!".
