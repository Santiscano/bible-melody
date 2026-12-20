// Prompt `songs-v1`: the faithful-translation skill adapted to lyric lines (ADR-0011).
// A TypeScript constant, not a file read at runtime, so it works when bundled.
// Changing any text here bumps PROMPT_VERSION; stored translations keep the version that made them.

export const PROMPT_VERSION = "songs-v1";

type GlossaryEntry = { en: string; es: readonly string[] };
type Unit = { ref: string; textEn: string };

const RULES = `You translate lines of an English worship song into neutral Latin American Spanish for a beginner learner of English. Each line is a separate item. The Spanish is a faithful mirror of the exact English line, never a poetic adaptation.

Rules:
- Translate exactly what is written. Do not add, omit, explain, interpret or harmonize with any Spanish Bible or any published Spanish version of the song.
- Keep the English clause order when natural Spanish allows it.
- Use simple, common Spanish words and "ustedes", never "vosotros".
- Do not rhyme, do not adapt the meter, do not smooth lines together. Each line stands alone; translate it line by line.
- If a line is repeated, translate it the same way every time.
- Use the glossary forms for names and key terms whenever the English term appears.
- Do not use brackets, braces, asterisks, notes, explanations or the words "es decir". Add parentheses only if the English line has them.
- Split each English line into 1 to 6 meaningful phrases, in order. The English phrases joined with spaces must give back the whole line, with the same words. The Spanish phrases joined with spaces must give back exactly your Spanish line.
- Keep each line's "ref" exactly as received.

Answer with JSON only, with one item for every line received: "lines", a list of objects with "ref", "textEs" and "phrasePairs", where "phrasePairs" is a list of objects with "en" and "es".`;

/** JSON Schema subset accepted by Gemini structured output. The app validates the rest itself. */
export const responseJsonSchema = {
  type: "object",
  properties: {
    lines: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        properties: {
          ref: { type: "string" },
          textEs: { type: "string" },
          phrasePairs: {
            type: "array",
            minItems: 1,
            maxItems: 6,
            items: {
              type: "object",
              properties: { en: { type: "string" }, es: { type: "string" } },
              required: ["en", "es"],
              additionalProperties: false,
            },
          },
        },
        required: ["ref", "textEs", "phrasePairs"],
        additionalProperties: false,
      },
    },
  },
  required: ["lines"],
  additionalProperties: false,
} as const;

/** The fixed instruction: rules plus the glossary (English term: accepted Spanish forms). */
export function systemPrompt(glossary: readonly GlossaryEntry[]): string {
  const entries = glossary.map((g) => `- ${g.en}: ${g.es.join(" / ")}`).join("\n");
  return `${RULES}\n\nGlossary (English term: accepted Spanish forms):\n${entries}`;
}

/**
 * The user turn: only the lines under their local refs and, on the corrective re-ask, which rules
 * the previous answer broke. Nothing identifies the song (no title, artist or ids).
 */
export function userPrompt(units: readonly Unit[], feedback: readonly string[] = []): string {
  return [
    "Translate these lines. Each one is a separate item.",
    JSON.stringify(units.map(({ ref, textEn }) => ({ ref, textEn }))),
    ...(feedback.length
      ? ["Your previous answer for these lines broke these rules; fix them:", ...feedback]
      : []),
  ].join("\n\n");
}
