import type { PhrasePair } from "../../../src/schemas/content";

export type Translation = { ref: string; textEs: string; phrasePairs: PhrasePair[] };
export type GlossaryEntry = { en: string; es: string[] };

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const FORBIDDEN = /[[\]{}*]|\bes decir\b/i;
const PARENTHESIS = /[()]/;

/** Rules of the faithful-translation skill. Returns the names of the broken rules. */
export function validateTranslation(
  textEn: string,
  t: Translation,
  glossary: readonly GlossaryEntry[],
): string[] {
  const broken: string[] = [];
  const en = normalize(textEn);
  const es = normalize(t.textEs);
  const contains = (text: string, term: string) => ` ${text} `.includes(` ${normalize(term)} `);

  if (normalize(t.phrasePairs.map((p) => p.en).join(" ")) !== en)
    broken.push("english-reconstruction");
  if (normalize(t.phrasePairs.map((p) => p.es).join(" ")) !== es)
    broken.push("spanish-reconstruction");
  const ratio = t.textEs.length / textEn.length;
  if (ratio < 0.8 || ratio > 1.6) broken.push("length-ratio");
  if (glossary.some((g) => contains(en, g.en) && !g.es.some((term) => contains(es, term)))) {
    broken.push("glossary");
  }
  const addedParenthesis = PARENTHESIS.test(t.textEs) && !PARENTHESIS.test(textEn);
  if (FORBIDDEN.test(t.textEs) || addedParenthesis) broken.push("forbidden");
  return broken;
}
