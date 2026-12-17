# Content sources (S-000)

Checked 2026-12-17. Licence detail: `## Licensing` in `docs/stories/S-000-spike-content-sources.md`.
Levels: `docs/research/level-check.md`.

## AC1 — Availability matrix

| Version | Text via YouVersion API (our key) | Text elsewhere | Audio of the same text | Verse timings | Private v1 | Public |
|---|---|---|---|---|---|---|
| **BSB** (3034) | Yes, but permanent storage is not allowed | `https://bereanbible.com/bsb.txt` (public domain) | Yes, direct MP3 from `openbible.com/audio/` | YouVersion lists them for its own recording; ours are computed locally | OK | OK |
| EASY (2079) | Listed only with `all_available=true`; metadata and passages return **403** | Publisher site, permission needed | Publisher site, listen-only. YouVersion audio: none (204) | No | NEEDS-PERMISSION | NEEDS-PERMISSION |
| WEB (206) | Yes | eBible.org (public domain) | Yes (eBible.org, LibriVox) | YouVersion lists them for a dramatized New Testament | OK | OK |
| ERV | Not listed for our key | Not checked | Not checked | — | NEEDS-PERMISSION | NEEDS-PERMISSION |
| NIrV (110) | Listed, 403 | Not checked | Not checked | — | NEEDS-PERMISSION | NEEDS-PERMISSION |
| Bible Brain versions | — | Pending: key requested, not received | Pending | Pending | NEEDS-PERMISSION | NEEDS-PERMISSION |

## AC2 — YouVersion Platform

Script: `spikes/s000/fetch-text.mjs`. No scripture is stored in this repository.

| Request | Result |
|---|---|
| `GET /v1/bibles` without a language | 422 `Request validation failed` |
| `GET /v1/bibles?language_ranges[]=en` | 200, 11 versions |
| Same with `all_available=true` | 200, 20 versions |
| `GET /v1/bibles/2079` and its passages (EASY) | 403 `Forbidden` |
| `GET /v1/bibles/3034/passages/JHN.1` (BSB) | 200, `{id, content, reference}` |

- `format=text` returns the whole chapter with no verse markers, so it cannot be split into verses.
- `format=html` marks verses with `<span class="yv-v" v="N">` and wraps headings (`yv-h`) and notes (`yv-n`).
- The owner reported accepting the EASY licence in the portal, but the API still refuses it. The licence
  endpoint reports `agreed_dt: null`; it says the same for BSB, so that field is not conclusive.

## AC3 — Audio

Method: local speech recognition (Whisper small.en) split at silences, compared word by word with
`bsb.txt` (939 words). Script: `spikes/s000/asr.mjs`. Spelling variants such as Nathanael/Nathaniel are ignored.

| Recording | Length | Pace | Differences from the text |
|---|---|---|---|
| **david** | 382 s | 147 wpm | None confirmed |
| hays | 410 s | 137 wpm | v34: heard "testify", text has "testified" (three models agree) |
| souer | 365 s | 155 wpm | v9: "every man" for "everyone" (smaller model only) |
| gilbert | 408 s | 138 wpm | v9: "every man" for "everyone" (smaller model only) |

- **Chosen: `https://openbible.com/audio/david/BSB_43_Jhn_001_D.mp3`.** Golden rule 6 outranks the slower pace of Hays.
- It starts with a spoken heading (audio Bible, John, chapter 1), which the aligner must skip.
- Nothing states whether the David voice is human or synthetic. The owner should listen and judge it.
- This is a machine comparison; nobody has listened to the chapter yet.

## AC6 — Recommendation

Use **BSB** (text from bereanbible.com, "david" audio from openbible.com) for v1. Keep EASY as the target
for an easier text once MissionAssist gives permission. Chapters are keyed by version, so adding it needs no redesign.
