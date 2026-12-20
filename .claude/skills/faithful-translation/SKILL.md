---
name: faithful-translation
description: Prompt, output schema, validators and glossary rules for producing learner-faithful Spanish mirror translations of English verses and lyric lines with phrase pairs. Use for any translation pipeline work or translation quality review.
---

# Faithful EN→ES mirror translation

Source of truth: ADR-0011 (supersedes ADR-0004). The rules below hold for every producer; ADR-0011 adds the translator port.

## Goal

Spanish that lets an A1–A2 learner map each English phrase to its meaning: faithful, complete, natural, and as close to the English structure as natural Spanish allows. Not a different Spanish Bible.

## Prompt (store as `scripts/content/prompts/translate_v1.md`)

System intent (summarize in the file, in English):

- You translate ONE English unit into Latin American neutral Spanish for a beginner English learner.
- Translate exactly what is written. Do not add, omit, explain or harmonize with any Spanish Bible.
- Keep the clause order of the English when Spanish allows it naturally.
- Use simple, common Spanish vocabulary. Use "ustedes" (not "vosotros").
- Use glossary forms for names and key terms.
- Return JSON only matching the schema.
  Context provided: previous and next units (read-only, for pronouns/references), glossary entries found in the unit.

## Output schema

```json
{
  "text_es": "string",
  "phrase_pairs": [{ "en": "string", "es": "string" }],
  "notes": "string|null"
}
```

Stored in camelCase (`textEs`, `phrasePairs`). `phrasePairs` split the English into 1–6 meaningful chunks (clauses/phrases), in order, covering all of it.

## Validators (all must pass)

1. Schema valid.
2. Reconstruction: `normalize(join(pairs.en)) == normalize(text_en)` (normalize = lowercase, collapse spaces, strip punctuation).
3. `join(pairs.es)` ≈ `text_es` (same normalization).
4. Length ratio `len(text_es)/len(text_en)` within [0.8, 1.6].
5. Glossary: if an English glossary term appears, its Spanish form appears.
6. No forbidden patterns: brackets with explanations, "es decir", footnote markers.
   Fail → retry once with the validator error appended → still failing → review queue.

## Glossary (`scripts/content/glossary.json`)

Names (Jesus→Jesús, Moses→Moisés, John→Juan…), key terms (Lord→Señor, kingdom of God→reino de Dios…). Owner can edit.

## Fallback / cross-check

DeepL or Google Cloud Translation free tiers for a second opinion on flagged units; never overwrite LLM output automatically.

## Lyrics

Same rules; preserve line-by-line correspondence; don't rhyme or adapt poetically.

## Producers (ADR-0011)

One stored shape and one validator set (`song-check` / `assembleSong`), two producers; each line stores `producer` (`session` | `gemini`), `model`, `promptVersion`, `reviewed: false`.

- **In-session (default, fallback):** Claude writes `translation.json` in a Claude Code session; scripts check and publish. No paid API (the Claude API adapter exists but is unused).
- **Gemini free tier (songs only, automatic after ingestion):** `src/server/services/songs/gemini.ts` calls REST `generateContent` with an injected `fetch`; prompt `songs-v1` lives in `src/server/services/songs/gemini-prompt.ts` (TS constant, same rules adapted to lyric lines, glossary rendered in the system text, `responseJsonSchema` with `lines[{ref, textEs, phrasePairs 1-6}]`).
  - Only the unique lyric lines are sent, as `{"ref":"1","textEn":"…"}` with local indexes from 1; never title, artist, video id or any database id. Feedback for the one corrective re-ask uses the same local indexes.
  - Opt-in first: nothing is sent unless `GEMINI_LYRICS_OPT_IN=yes` (exact, case-sensitive). Set it only after the owner records the licensing decision (publisher permission or accepted risk) in the story; a key alone never sends a lyric line.
  - Key only in the `x-goog-api-key` header from `GEMINI_API_KEY`; models allow-listed (`gemini-3.8-flash` default, `gemini-3.5-flash-lite`).
  - Any problem (invalid JSON, `finishReason` other than `STOP` including RECITATION/SAFETY, quota, unavailable) leaves the song `pendingTranslation` with a reason code; never log or store Google's raw answer, the prompt or rejected output; never obfuscate lyrics to pass a filter.
  - Changing the prompt text bumps `PROMPT_VERSION`; stored translations keep the version that produced them.
