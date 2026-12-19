import { splitPhrases } from "@/lib/sync";
import type { PhrasePair } from "@/schemas/content";

/** One thing to translate: a Bible verse or a lyric line. */
export type Unit = { ref: string; n: number; textEn: string };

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
  /** English left for a term once longer entries containing it, such as idioms, are set aside. */
  const without = (term: string) =>
    glossary
      .map((g) => normalize(g.en))
      .filter((longer) => longer !== normalize(term) && contains(longer, term))
      .reduce((text, longer) => ` ${text} `.replaceAll(` ${longer} `, " | "), en);
  const wrong = glossary.some(
    (g) => contains(without(g.en), g.en) && !g.es.some((term) => contains(es, term)),
  );
  if (wrong) broken.push("glossary");
  const addedParenthesis = PARENTHESIS.test(t.textEs) && !PARENTHESIS.test(textEn);
  if (FORBIDDEN.test(t.textEs) || addedParenthesis) broken.push("forbidden");
  return broken;
}

export type Usage = { inputTokens: number; outputTokens: number; costUsd: number };

/** One request to the translator: the units, and what was wrong last time, if anything. */
export type Ask = (
  verses: Unit[],
  feedback: string[],
) => Promise<{ translations: Translation[]; model: string; usage: Usage }>;

export type TranslateResult = {
  translations: Translation[];
  failures: { ref: string; problems: string[] }[];
  model: string;
  costUsd: number;
};

const PART = 30;

/** Every rule a translation must pass before it can be published. */
export function problemsOf(
  verse: Unit,
  t: Translation | undefined,
  glossary: readonly GlossaryEntry[],
): string[] {
  if (!t) return ["missing"];
  const problems = validateTranslation(verse.textEn, t, glossary);
  if (
    !splitPhrases(
      verse.textEn,
      t.phrasePairs.map((p) => p.en),
    )
  )
    problems.push("split-en");
  if (
    !splitPhrases(
      t.textEs,
      t.phrasePairs.map((p) => p.es),
    )
  )
    problems.push("split-es");
  return problems;
}

/**
 * Translates in parts of 30 verses. Verses that break a rule are asked for once more, with the
 * reasons; whatever still fails is reported and left out, so it can never be published.
 */
export async function translateVerses(
  verses: Unit[],
  glossary: readonly GlossaryEntry[],
  ask: Ask,
): Promise<TranslateResult> {
  const done = new Map<string, Translation>();
  let failures: TranslateResult["failures"] = [];
  let model = "";
  let costUsd = 0;

  const run = async (batch: Unit[], feedback: string[]) => {
    const answer = await ask(batch, feedback);
    model = answer.model;
    costUsd += answer.usage.costUsd;
    const failed: TranslateResult["failures"] = [];
    for (const verse of batch) {
      const t = answer.translations.find((x) => x.ref === verse.ref);
      const problems = problemsOf(verse, t, glossary);
      if (t && problems.length === 0) done.set(verse.ref, t);
      else failed.push({ ref: verse.ref, problems });
    }
    return failed;
  };

  for (let i = 0; i < verses.length; i += PART) {
    const failed = await run(verses.slice(i, i + PART), []);
    if (failed.length === 0) continue;
    const again = verses.filter((v) => failed.some((f) => f.ref === v.ref));
    const feedback = failed.map((f) => `${f.ref}: ${f.problems.join(", ")}`);
    failures = failures.concat(await run(again, feedback));
  }
  return {
    translations: verses.flatMap((v) => done.get(v.ref) ?? []),
    failures,
    model,
    costUsd,
  };
}
