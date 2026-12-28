import "server-only";
import { z } from "zod";
import { isAllowedModel, nextPacificMidnight } from "./gemini-config";
import { responseJsonSchema, systemPrompt, userPrompt } from "./gemini-prompt";

// Gemini free tier through REST `generateContent` with an injected fetch (ADR-0011). Nothing here
// logs or rethrows a request or response body: every failure becomes a TranslatorError that
// carries a reason code only (S-035 AC6, licensing G1, G3, G5).

const HOST = "generativelanguage.googleapis.com";
const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_WAIT_MS = 60_000;

export type TranslatorReason =
  | "translationInvalid"
  | "translatorQuotaExceeded"
  | "translatorUnavailable"
  | "translatorDailyCapReached"
  | "translationInterrupted";

/** Why an attempt ended. The message is the reason code; there is no `cause` and no body. */
export class TranslatorError extends Error {
  readonly reason: TranslatorReason;
  readonly notBefore?: Date;
  constructor(reason: TranslatorReason, notBefore?: Date) {
    super(reason);
    this.name = "TranslatorError";
    this.reason = reason;
    if (notBefore) this.notBefore = notBefore;
  }
}

type Phrase = { en: string; es: string };
type Unit = { ref: string; n: number; textEn: string };
type GlossaryEntry = { en: string; es: readonly string[] };
type Usage = { inputTokens: number; outputTokens: number; costUsd: number };
export type GeminiAsk = (
  units: Unit[],
  feedback: string[],
) => Promise<{
  translations: { ref: string; textEs: string; phrasePairs: Phrase[] }[];
  model: string;
  usage: Usage;
}>;

export type TranslatorGate = {
  run<T>(task: () => Promise<T>): Promise<T>;
  reserveCall(): Promise<
    | { ok: true }
    | {
        ok: false;
        reason: "translatorQuotaExceeded" | "translatorUnavailable" | "translatorDailyCapReached";
        retryAfter: Date;
      }
  >;
  setNotBefore(
    until: Date,
    reason: "translatorQuotaExceeded" | "translatorUnavailable",
  ): Promise<void>;
};

export type GeminiOptions = {
  apiKey: string;
  model: string;
  fetch?: typeof fetch;
  now?: () => Date;
  gate: TranslatorGate;
  timeoutMs?: number;
  /** Defaults to the shared glossary (`@/server/domain/glossary`). */
  glossary?: readonly GlossaryEntry[];
};

const Answer = z.object({
  lines: z
    .array(
      z.object({
        ref: z.string(),
        textEs: z.string(),
        phrasePairs: z
          .array(z.object({ en: z.string(), es: z.string() }))
          .min(1)
          .max(6),
      }),
    )
    .min(1),
});

const Envelope = z.object({
  candidates: z
    .array(
      z.object({
        finishReason: z.string().optional(),
        content: z.object({ parts: z.array(z.object({ text: z.string().optional() })) }).optional(),
      }),
    )
    .optional(),
  usageMetadata: z
    .object({
      promptTokenCount: z.number().optional(),
      candidatesTokenCount: z.number().optional(),
    })
    .optional(),
});

/** Seconds from `15s`, `37.5s` (RetryInfo) or a delta-seconds / HTTP-date Retry-After. */
function secondsFrom(value: unknown, now: Date): number | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  const match = /^(\d+(?:\.\d+)?)s?$/.exec(text);
  if (match) return Number(match[1]);
  const at = Date.parse(text);
  return Number.isNaN(at) ? null : Math.max(0, (at - now.getTime()) / 1000);
}

/** The parts of a response the adapter uses, with the body already read (inside the timeout). */
type Reply = { status: number; ok: boolean; retryAfter: string | null; text: string };

/** What a 429 asks for, read defensively: the body shape is not documented. Never kept. */
function quotaWait(reply: Reply, now: Date) {
  let body: unknown = null;
  try {
    body = JSON.parse(reply.text);
  } catch {
    /* no usable body */
  }
  const error = (body as { error?: { status?: unknown; details?: unknown } } | null)?.error;
  const details = Array.isArray(error?.details) ? (error.details as Record<string, unknown>[]) : [];
  let seconds = secondsFrom(reply.retryAfter, now);
  let daily = false;
  for (const d of details) {
    if (d && typeof d === "object" && String(d["@type"]).endsWith("RetryInfo")) {
      const s = secondsFrom(d.retryDelay, now);
      if (s !== null) seconds = Math.max(seconds ?? 0, s);
    }
    if (d && typeof d === "object" && Array.isArray(d.violations))
      for (const v of d.violations as Record<string, unknown>[])
        if (/PerDay/i.test(String(v?.quotaId ?? ""))) daily = true;
  }
  if (/quota_exceeded/i.test(String(error?.status ?? ""))) daily = true;
  return { seconds, daily };
}

export function geminiTranslator(options: GeminiOptions): GeminiAsk {
  if (!isAllowedModel(options.model)) throw new TranslatorError("translatorUnavailable");
  const { apiKey, model, gate } = options;
  const doFetch = options.fetch ?? globalThis.fetch;
  const now = options.now ?? (() => new Date());
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const url = `https://${HOST}/v1beta/models/${model}:generateContent`;
  let glossary = options.glossary;

  // `wait` pushes the global not-before: only a 429 or 503 from Google does (a daily-cap refusal of
  // our own gate must not, or later songs would read a quota wait and a raised cap would not apply).
  const fail = async (reason: TranslatorReason, notBefore?: Date, wait = false): Promise<never> => {
    if (notBefore && wait) {
      try {
        await gate.setNotBefore(
          notBefore,
          reason === "translatorUnavailable" ? reason : "translatorQuotaExceeded",
        );
      } catch {
        /* the reason code still reaches the caller */
      }
    }
    throw new TranslatorError(reason, notBefore);
  };

  /** Sends one request and reads its whole body; the timeout stays active until the body ends. */
  async function call(system: string, user: string): Promise<Reply> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await doFetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseJsonSchema,
            temperature: 0.2,
          },
        }),
        signal: controller.signal,
      });
      return {
        status: response.status,
        ok: response.ok,
        retryAfter: response.headers.get("retry-after"),
        text: await response.text(),
      };
    } catch {
      return fail("translatorUnavailable");
    } finally {
      clearTimeout(timer);
    }
  }

  return (units, feedback) =>
    gate.run(async () => {
      const reserved = await gate.reserveCall();
      if (!reserved.ok) return fail(reserved.reason, reserved.retryAfter);

      const entries: readonly GlossaryEntry[] =
        glossary ?? (glossary = await (await import("@/server/domain/glossary")).loadGlossary());
      // Local indexes from 1: nothing in the request identifies the song (licensing G3).
      const local = new Map(units.map((u, i) => [`${i + 1}`, u.ref]));
      const wire = units.map((u, i) => ({ ref: `${i + 1}`, textEn: u.textEn }));
      const toLocal = (line: string) =>
        units.reduce(
          (text, u, i) =>
            text.startsWith(`${u.ref}:`) ? `${i + 1}:${text.slice(u.ref.length + 1)}` : text,
          line,
        );

      const response = await call(systemPrompt(entries), userPrompt(wire, feedback.map(toLocal)));

      if (response.status === 429) {
        const { seconds, daily } = quotaWait(response, now());
        const asked = seconds === null ? null : new Date(now().getTime() + seconds * 1000);
        const midnight = nextPacificMidnight(now());
        const until = daily
          ? asked && asked > midnight
            ? asked
            : midnight
          : (asked ?? new Date(now().getTime() + DEFAULT_WAIT_MS));
        return fail("translatorQuotaExceeded", until, true);
      }
      if (response.status === 503) {
        return fail("translatorUnavailable", new Date(now().getTime() + DEFAULT_WAIT_MS), true);
      }
      if (!response.ok) return fail("translatorUnavailable");

      let envelope: z.infer<typeof Envelope>;
      let answer: z.infer<typeof Answer>;
      try {
        envelope = Envelope.parse(JSON.parse(response.text));
        const first = envelope.candidates?.[0];
        if (!first || first.finishReason !== "STOP") throw new Error();
        const text = (first.content?.parts ?? []).map((p) => p.text ?? "").join("");
        answer = Answer.parse(JSON.parse(text));
      } catch {
        return fail("translationInvalid");
      }

      return {
        translations: answer.lines.map((l) => ({ ...l, ref: local.get(l.ref) ?? l.ref })),
        model,
        usage: {
          inputTokens: envelope.usageMetadata?.promptTokenCount ?? 0,
          outputTokens: envelope.usageMetadata?.candidatesTokenCount ?? 0,
          costUsd: 0,
        },
      };
    });
}
