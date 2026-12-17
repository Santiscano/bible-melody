# Level check: John 1:1–14 (S-000, AC4)

Checked 2026-12-17 by `learning-designer`. CEFR levels are expert estimates, not test results.

| Version | Words v1–14 | Sentences | Words per sentence | Longest sentence | Estimated CEFR |
|---|---|---|---|---|---|
| BSB | 224 | 15 | 14.9 | 40 words (v12–13) | **B1** for v1–14; **A2+** for most of v35–51 |
| WEB | about 225 | about 15 | about 15 | about 45 words (v12–13) | **B1**, slightly harder than BSB |
| EASY | not measured (403) | – | 20 maximum (secondary source) | – | **A2**, provisional |

**How measured.** BSB: counted from `bsb.txt`, each verse confirmed by pattern search. WEB: counted by the web-fetch
tool's model, not from raw text ([eBible](https://ebible.org/eng-web/JHN01.htm): 225; a second pass on bible-api.com: 227). Recount if WEB is ever shortlisted.

## Reasons
- **BSB.** Most words are short and frequent. The difficulty is long, abstract sentences: "without Him nothing was made
  that has been made" (v3), "born not of blood, nor of the desire or will of man" (v13). Hard words: *testify, witness,
  overcome, recognize, receive, flesh, dwelling, glory, grace*. Longest verse: v14 (31 words).
- **WEB.** Same length and structure, with less everyday wording: *enlightens* (v9), "will of the flesh" (v13), "only born" (v14).
- **EASY.** The publisher states a [vocabulary of 1200 common words](https://www.easyenglish.bible/?p=37). A secondary source gives
  [2800 words, 20-word sentences, no passives and few clauses](https://www.usefulbible.com/information/easyenglish.htm). No EASY text was read; recheck if access is granted.

## Recommendation for an A1–A2 learner
1. **EASY is the best fit on level** and stays the target, but it is blocked.
2. **Use BSB for the first version.** It is above A1–A2, so it is usable only with the supports below.
3. **Do not use WEB**: it is no easier. This gap affects principle 2 of `docs/learning-method.md` (A1–A2 text), so the owner should accept it knowingly.

## Supports that make BSB workable
All numbers are config defaults to tune with real use. No grammar notes and no word lists.
- **Spanish mirror always visible at first** (Reader and stage 1), close to the English order and split into phrase pairs, so long sentences are understood in pieces.
- **Default speed 0.75×**: the "david" audio runs at 147 wpm, so about 110 wpm. Offer 0.9× and 1.0×; remember the choice. Nobody has yet checked how it sounds slowed down.
- **Understand before mining**: listen in the Reader with both languages, then English only, then audio only. Replay and "repeat ×3" in one tap.
- **The learner picks verses**; never add the whole chapter automatically. Mark verses over 30 words (v14, v33) as "Versículo largo" and suggest them last.
- **Measure verse length at 1.0×**, so that slowing the audio does not change the limits for long verses.
- **Incomplete verses**: v24 is a fragment that ends in v25; v12–13 and v26–27 also run on. Do not suggest v24 alone.

## Mine first (13 words or fewer, unless noted)
1. Concrete story: **v36, v37, v35, v46, v6**
2. Short and repetitive: **v2, v4, v49** (15 words)
3. Short but more abstract: **v5, v11**

That is 10 cards, one day at the default `queue.new_per_day` of 10; 5 per day is a gentler start.
Leave for later: v3, v7, v10, v12–14, v18, v33.
