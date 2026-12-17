import { readFile } from "node:fs/promises";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod/v4";
import type { Ask } from "./translate";
import type { GlossaryEntry } from "./translation";

export const MODEL = "claude-opus-5-5";
export const PROMPT_VERSION = "v1";
/** US dollars per million tokens for claude-opus-5-5. */
const PRICE = { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 };

const Answer = z.object({
  verses: z.array(
    z.object({
      ref: z.string(),
      textEs: z.string(),
      phrasePairs: z.array(z.object({ en: z.string(), es: z.string() })),
    }),
  ),
});

/** Translator backed by the Claude API. Reads credentials from the environment, never from code. */
export async function claudeTranslator(glossary: readonly GlossaryEntry[]): Promise<Ask> {
  const client = new Anthropic();
  const prompt = await readFile(`scripts/content/prompts/translate_${PROMPT_VERSION}.md`, "utf8");
  const system = `${prompt}\n\nGlossary (English term: accepted Spanish forms):\n${glossary
    .map((g) => `- ${g.en}: ${g.es.join(" / ")}`)
    .join("\n")}\n\nAnswer with every verse you receive, keeping its ref.`;

  return async (verses, feedback) => {
    const request = [
      "Translate these verses. Each one is a separate item.",
      JSON.stringify(verses.map(({ ref, textEn }) => ({ ref, textEn }))),
      ...(feedback.length
        ? ["Your previous answer for these verses broke these rules; fix them:", ...feedback]
        : []),
    ].join("\n\n");
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 32000,
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: request }],
      output_config: { effort: "high", format: betaZodOutputFormat(Answer) },
      // If a safety filter declines by mistake, the API retries on its default fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    if (response.stop_reason === "refusal") throw new Error(`Claude declined: ${verses[0].ref}`);
    if (response.stop_reason === "max_tokens") throw new Error(`Answer cut off: ${verses[0].ref}`);
    if (!response.parsed_output) throw new Error(`Unreadable answer: ${verses[0].ref}`);
    const u = response.usage;
    const costUsd =
      (u.input_tokens * PRICE.input +
        u.output_tokens * PRICE.output +
        (u.cache_creation_input_tokens ?? 0) * PRICE.cacheWrite +
        (u.cache_read_input_tokens ?? 0) * PRICE.cacheRead) /
      1e6;
    return {
      translations: response.parsed_output.verses,
      model: response.model,
      usage: { inputTokens: u.input_tokens, outputTokens: u.output_tokens, costUsd },
    };
  };
}
