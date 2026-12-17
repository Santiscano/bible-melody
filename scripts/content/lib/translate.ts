import { splitPhrases } from "../../../src/lib/sync";
import type { SourceVerse } from "./bsb";
import { validateTranslation, type GlossaryEntry, type Translation } from "./translation";

export type Usage = { inputTokens: number; outputTokens: number; costUsd: number };

/** One request to the translator: the verses, and what was wrong last time, if anything. */
export type Ask = (
  verses: SourceVerse[],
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
  verse: SourceVerse,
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
  verses: SourceVerse[],
  glossary: readonly GlossaryEntry[],
  ask: Ask,
): Promise<TranslateResult> {
  const done = new Map<string, Translation>();
  let failures: TranslateResult["failures"] = [];
  let model = "";
  let costUsd = 0;

  const run = async (batch: SourceVerse[], feedback: string[]) => {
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
