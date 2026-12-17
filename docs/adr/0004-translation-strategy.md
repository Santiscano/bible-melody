# ADR-0004: Spanish mirror translation strategy

- **Status:** Proposed — applied in v1 under the owner's delegated approval (2026-12-17); awaiting explicit confirmation
- **Date:** 2026-12-16
- **Deciders:** Owner, proposed by `translation-engineer` + `learning-designer`

## Context
The Spanish text must be a **faithful mirror of the exact English text shown** (not a separate
Spanish Bible such as RVR1960), so the learner can map English phrases to their meaning.
Translations are generated once per verse/lyric line and cached. Volume: the whole Bible is a few
million characters; songs are tiny. Personal, non-commercial use.

## Options considered
### A — Machine translation APIs (Google Cloud Translation, DeepL API Free, Microsoft Translator)
- Pros: cheap/free tiers (Google and DeepL free tiers ≈ 500k chars/month; Microsoft ≈ 2M chars/month), fast.
- Cons: sentence-level only; no phrase alignment; occasional over-idiomatic or wrong register; no control over "learner-faithful" style.
### B — LLM translation (Claude API) with a strict prompt and structured output
- Pros: can be instructed to stay close to English structure while being natural Spanish; returns phrase pairs (EN chunk ↔ ES chunk) for highlighting; can use chapter context for pronouns/references; consistent terminology via glossary.
- Cons: small cost per chapter; needs validation for hallucination/omissions.
### C — Human translation
- Out of scope for a solo dev.

## Decision (proposed)
**B as primary, A as fallback/cross-check.**
- Prompt rules (versioned, `prompt_version` stored): translate only the given English; keep every
  clause; no theological expansion; no importing wording from Spanish Bibles; prefer structure
  close to English when natural; A1–A2-friendly Spanish; keep proper names in standard Spanish
  Bible forms (Jesús, Moisés…) via a glossary file.
- Output JSON: `{ "text_es": str, "phrase_pairs": [{"en": str, "es": str}], "notes": str? }`.
- Automatic checks: every `phrase_pairs.en` concatenates back to the English text (modulo spacing/punctuation); length ratio within bounds; glossary terms respected.
- Optional cross-check with DeepL/Google for low-confidence verses.
- All translations start `reviewed=false`; the Reader lets the owner flag/fix a translation.

## Consequences
- Licensing: translating a copyrighted English version creates a derivative text; acceptable for private personal use only. `licensing-guardian` must re-evaluate before any public release.
- Need `ANTHROPIC_API_KEY` (and optionally `DEEPL_API_KEY`).

## Verification
Spot-check 30 verses of John 1–2: ≥ 95% judged faithful by owner; phrase-pair reconstruction check passes 100%.
