---
name: youversion-content
description: Project-specific rules for ingesting Bible text from the YouVersion Platform API (and other approved Bible sources) into the content pipeline with provenance, normalization and caching. Use with the official YouVersion Platform skills when writing ingestion code.
---

# Ingesting Bible content

## Prefer official knowledge
If installed, load the official YouVersion skills (`youversion-platform-api`, `youversion-platform-js`) for endpoint details. This skill adds *project* rules on top.
Docs: https://platform.youversion.com (verify endpoints there; do not guess).

## Storage limit
YouVersion forbids storing its Bible text permanently. The v1 source is BSB from `bereanbible.com` (ADR-0003).
Steps 2 and 5 below apply only to sources whose Licensing verdict allows storage.

## Where project rules override the official skills
- App key: always read `YOUVERSION_APP_KEY` from env, server/scripts only. Ignore "app keys are not secrets" and the `YVP_APP_KEY` name.
- Do not add `@youversion/platform-core` or `jsdom` without an accepted ADR. Use pnpm, never npm.
- Version 3034 (BSB) is only an example default; the version comes from ADR-0003.
- `format=text` omits headings and notes; use `format=html` when they must be stored.
- Never run `scripts/forward_test_skill.py` (upstream Codex test harness).

## Known gotchas (verify)
- App key goes in the `X-YVP-App-Key` header; read from env `YOUVERSION_APP_KEY`.
- Listing Bibles requires a language filter (e.g., `language_ranges[]=en`), otherwise the API returns 422.
- Rate limits are enforced; read limit headers and back off.

## Procedure
1. Resolve the version ID for the chosen version code (ADR-0003) and store it in `bible_version` with license and attribution text.
2. Fetch per chapter; save raw JSON to `scripts/content/data/raw/ (gitignored, never in MongoDB) <source>/<version>/<CHAPTER>.json`.
3. Parse into verses: `ref` (`JHN.1.1`), `text_en` (display), plus `headings`, `footnotes` stored separately.
4. Normalization (documented, reversible): collapse whitespace, normalize quotes to typographic, strip verse-number markers and footnote anchors from display text. Never change words.
5. Upsert passages with provenance `{source, version, license, url, fetched_at}`.
6. Emit a report: verse count vs. expected canonical count for the chapter; missing/merged verses (some versions combine verses like "1-2" → store as a range ref `JHN.1.1-2` and record it).

## Tests
- Parser tests from recorded fixtures (including combined verses and headings).
- No live calls in CI; `--live` flag for manual smoke test.
