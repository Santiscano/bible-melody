// S-035 T1 (AC3, AC4, AC6, AC8): the Gemini adapter against a fake fetch. No real network.
import { describe, expect, it, vi } from "vitest";
import {
  BODY_MARKER,
  DUMMY_KEY,
  GEMINI_HOST,
  NEXT_PACIFIC_MIDNIGHT,
  NOW,
  VIDEO,
  answerOf,
  bare429,
  brokenReconstruction,
  candidate,
  dailyQuota429,
  denied403,
  geminiValid,
  loadGemini,
  loadPrompt,
  maxTokens,
  notJson,
  recitation,
  retryAfterHeader429,
  retryInfo429,
  safetyStop,
  unavailable503,
  unitsIn,
  type DomainUnit,
  type TranslatorGate,
  type TranslatorReason,
} from "../helpers/gemini-fake";
import { LYRICS, SPANISH } from "../helpers/songs-api";

const units: DomainUnit[] = LYRICS.map((textEn, i) => ({
  ref: `${VIDEO}.${i}`,
  n: i + 1,
  textEn,
}));
const wire = (us: DomainUnit[]) => us.map((u, i) => ({ ref: `${i + 1}`, textEn: u.textEn }));

function stubGate(over: Partial<TranslatorGate> = {}) {
  const gate: TranslatorGate & {
    setNotBefore: ReturnType<typeof vi.fn>;
    reserveCall: ReturnType<typeof vi.fn>;
  } = {
    run: <T>(task: () => Promise<T>) => task(),
    reserveCall: vi.fn(async () => ({ ok: true as const })),
    setNotBefore: vi.fn(async () => {}),
    ...over,
  } as never;
  return gate;
}

async function build(
  respond: (url: string, init: RequestInit) => Response | Promise<Response>,
  options: { model?: string; gate?: TranslatorGate; timeoutMs?: number } = {},
) {
  const { geminiTranslator, TranslatorError } = await loadGemini();
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return respond(String(input), init ?? {});
  });
  const gate = (options.gate ?? stubGate()) as ReturnType<typeof stubGate>;
  const ask = geminiTranslator({
    apiKey: DUMMY_KEY,
    model: options.model ?? "gemini-3.8-flash",
    fetch: fetch as unknown as typeof globalThis.fetch,
    now: () => NOW,
    gate,
    timeoutMs: options.timeoutMs,
  });
  return { ask, calls, fetch, gate, TranslatorError };
}
async function failure(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    return error as Error & { reason: TranslatorReason; notBefore?: Date };
  }
  throw new Error("expected the translator to fail");
}

describe("S-035 AC8 free tier only: the request goes to one fixed endpoint", () => {
  it("AC8 posts to the models/{model}:generateContent path of the Gemini host and nothing else", async () => {
    const { ask, calls } = await build(() => geminiValid(wire(units)));
    await ask(units, []);
    expect(calls).toHaveLength(1);
    const url = new URL(calls[0].url);
    expect(url.protocol).toBe("https:");
    expect(url.hostname).toBe(GEMINI_HOST);
    expect(url.pathname).toBe("/v1beta/models/gemini-3.8-flash:generateContent");
    expect(calls[0].init.method).toBe("POST");
  });
  it.each(["gemini-3.8-flash", "gemini-3.5-flash-lite"])(
    "AC8 allows the free-tier model %s",
    async (model) => {
      const { ask, calls } = await build(() => geminiValid(wire(units)), { model });
      await ask(units, []);
      expect(new URL(calls[0].url).pathname).toBe(`/v1beta/models/${model}:generateContent`);
    },
  );
  it.each(["gemini-2.5-pro", "gemini-3.8-flash:streamGenerateContent", "../models/x", ""])(
    "AC8 refuses the model %j before any request",
    async (model) => {
      const { geminiTranslator } = await loadGemini();
      const fetch = vi.fn();
      expect(() =>
        geminiTranslator({
          apiKey: DUMMY_KEY,
          model,
          fetch: fetch as never,
          now: () => NOW,
          gate: stubGate(),
        }),
      ).toThrow();
      expect(fetch).not.toHaveBeenCalled();
    },
  );
  it("AC8 asks for JSON output with a response schema and uses no paid or extra feature", async () => {
    const { ask, calls } = await build(() => geminiValid(wire(units)));
    await ask(units, []);
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseJsonSchema).toEqual(expect.any(Object));
    for (const forbidden of ["tools", "cachedContent", "fileData", "googleSearch"])
      expect(JSON.stringify(body)).not.toContain(forbidden);
  });
  it("AC8 reserves a call of the daily cap before the request and sends nothing when refused", async () => {
    const gate = stubGate({
      reserveCall: vi.fn(async () => ({
        ok: false as const,
        reason: "translatorDailyCapReached" as const,
        retryAfter: NEXT_PACIFIC_MIDNIGHT,
      })),
    });
    const { ask, fetch, TranslatorError } = await build(() => geminiValid(wire(units)), { gate });
    const error = await failure(() => ask(units, []));
    expect(error).toBeInstanceOf(TranslatorError);
    expect(error.reason).toBe("translatorDailyCapReached");
    expect(error.notBefore).toEqual(NEXT_PACIFIC_MIDNIGHT);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("AC8 reserves exactly one call per request, counted even when the call fails", async () => {
    const { ask, gate } = await build(() => unavailable503());
    await failure(() => ask(units, []));
    expect(gate.reserveCall).toHaveBeenCalledTimes(1);
  });
});

describe("S-035 AC6 the key and the lyrics go only where they belong", () => {
  it("AC6 sends the key in the x-goog-api-key header and never in the URL", async () => {
    const { ask, calls } = await build(() => geminiValid(wire(units)));
    await ask(units, []);
    expect(new Headers(calls[0].init.headers).get("x-goog-api-key")).toBe(DUMMY_KEY);
    expect(calls[0].url).not.toMatch(/[?&]key=/i);
    expect(calls[0].url).not.toContain(DUMMY_KEY);
    expect(String(calls[0].init.body)).not.toContain(DUMMY_KEY);
  });
  it("AC6 the body carries the unique lines under local indexes and no video id, title or ids (G3)", async () => {
    const { ask, calls } = await build(() => geminiValid(wire(units)));
    await ask(units, []);
    const body = String(calls[0].init.body);
    expect(unitsIn(body)).toEqual(wire(units));
    expect(body).not.toContain(VIDEO);
    expect(body).not.toMatch(/lrclib|youtube|videoId|"title"|"artist"/i);
  });
  it("AC6 feedback for the corrective re-ask names rules but uses local indexes, not the video id", async () => {
    const { ask, calls } = await build(() => geminiValid(wire(units.slice(1, 2))));
    await ask(units.slice(1, 2), [`${VIDEO}.1: glossary, english-reconstruction`]);
    const body = String(calls[0].init.body);
    expect(body).toContain("glossary");
    expect(body).toContain("english-reconstruction");
    expect(body).not.toContain(VIDEO);
  });
  it("AC6 the prompt version is songs-v1", async () => {
    expect((await loadPrompt()).PROMPT_VERSION).toBe("songs-v1");
  });
  it.each([
    ["429 with a body", () => retryInfo429(30)],
    ["503", () => unavailable503()],
    ["403", () => denied403()],
    ["not JSON", () => notJson()],
    [
      "a network failure",
      () => Promise.reject(new TypeError(`fetch failed ${DUMMY_KEY} ${LYRICS[0]}`)),
    ],
  ])(
    "AC6 a %s error exposes only its reason code, never the key, lyrics or Google's body",
    async (_n, respond) => {
      const { ask } = await build(respond as never);
      const error = await failure(() => ask(units, []));
      const everything = `${error.name} ${error.message} ${error.stack ?? ""} ${JSON.stringify(error)}`;
      expect(everything).toContain(error.reason);
      for (const secret of [DUMMY_KEY, BODY_MARKER, ...LYRICS, ...SPANISH.values(), GEMINI_HOST])
        expect(everything).not.toContain(secret);
      expect((error as { cause?: unknown }).cause).toBeUndefined();
    },
  );
});

describe("S-035 answers: a valid answer is parsed back to the caller's refs", () => {
  it("AC1 returns translations under the caller's refs, with the model and usage", async () => {
    const { ask } = await build(() => geminiValid(wire(units)));
    const result = await ask(units, []);
    expect(result.model).toBe("gemini-3.8-flash");
    expect(result.translations.map((t) => t.ref)).toEqual(units.map((u) => u.ref));
    expect(result.translations[0]).toMatchObject({
      textEs: SPANISH.get(LYRICS[0]),
      phrasePairs: [{ en: LYRICS[0], es: SPANISH.get(LYRICS[0]) }],
    });
    expect(result.usage).toMatchObject({ inputTokens: 120, outputTokens: 80, costUsd: 0 });
  });
  it("AC3 hands a broken reconstruction to the shared validators instead of fixing it", async () => {
    const { ask } = await build(() => brokenReconstruction(wire(units)));
    const result = await ask(units, []);
    expect(result.translations[0].phrasePairs[0].en).toBe("Something else entirely");
  });
});

describe("S-035 AC3 answers that cannot be used are translationInvalid", () => {
  it.each([
    ["not JSON", () => notJson()],
    ["finishReason MAX_TOKENS", () => maxTokens()],
    ["finishReason RECITATION", () => recitation()],
    ["finishReason SAFETY", () => safetyStop()],
    [
      "no candidates (blocked prompt)",
      () =>
        new Response(JSON.stringify({ promptFeedback: { blockReason: "OTHER" } }), { status: 200 }),
    ],
    ["JSON that is not the schema", () => candidate(JSON.stringify({ translations: [] }))],
    ["an empty lines array", () => answerOf([])],
    ["a line without phrase pairs", () => answerOf([{ ref: "1", textEs: "x", phrasePairs: [] }])],
  ])("AC3 %s", async (_n, respond) => {
    const { ask, fetch } = await build(respond as never);
    const error = await failure(() => ask(units, []));
    expect(error.reason).toBe("translationInvalid");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("S-035 AC4 quota, limits and silence keep the song waiting", () => {
  const cases: [string, () => Response, TranslatorReason, Date | null][] = [
    [
      "429 with RetryInfo 37s",
      () => retryInfo429(37),
      "translatorQuotaExceeded",
      new Date(NOW.getTime() + 37_000),
    ],
    [
      "429 with a Retry-After header of 120",
      () => retryAfterHeader429(120),
      "translatorQuotaExceeded",
      new Date(NOW.getTime() + 120_000),
    ],
    [
      "429 for the daily quota",
      () => dailyQuota429(),
      "translatorQuotaExceeded",
      NEXT_PACIFIC_MIDNIGHT,
    ],
    ["a bare 429", () => bare429(), "translatorQuotaExceeded", new Date(NOW.getTime() + 60_000)],
    ["503", () => unavailable503(), "translatorUnavailable", new Date(NOW.getTime() + 60_000)],
    ["403", () => denied403(), "translatorUnavailable", null],
  ];
  it.each(cases)(
    "AC4 %s -> one request, reason and not-before recorded",
    async (_n, respond, reason, until) => {
      const { ask, fetch, gate } = await build(respond);
      const error = await failure(() => ask(units, []));
      expect(error.reason).toBe(reason);
      expect(fetch).toHaveBeenCalledTimes(1); // no retry inside the adapter
      if (until) {
        expect(error.notBefore).toEqual(until);
        expect(gate.setNotBefore).toHaveBeenCalledWith(until, reason); // S-039: with its cause
      }
    },
  );
  it("AC4 never shortens the wait: a Retry-After under a minute still waits at least what Google asked", async () => {
    const { ask } = await build(() => retryAfterHeader429(5));
    const error = await failure(() => ask(units, []));
    expect(error.notBefore!.getTime()).toBeGreaterThanOrEqual(NOW.getTime() + 5_000);
  });
  it("AC4 a network failure is translatorUnavailable after one request", async () => {
    const { ask, fetch } = await build(() => Promise.reject(new TypeError("fetch failed")));
    expect((await failure(() => ask(units, []))).reason).toBe("translatorUnavailable");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("AC4 no answer within timeoutMs aborts the request and is translatorUnavailable", async () => {
    const { ask, fetch } = await build(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          (init.signal as AbortSignal | undefined)?.addEventListener("abort", () =>
            reject((init.signal as AbortSignal).reason),
          );
        }),
      { timeoutMs: 40 },
    );
    expect((await failure(() => ask(units, []))).reason).toBe("translatorUnavailable");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it.each([200, 429])(
    "AC4 a %i whose body never ends is aborted by the timeout, not left hanging in the queue",
    async (status) => {
      // Headers arrive at once; the body stays open until the request is aborted, like a real
      // stalled connection. The timeout must still be active while the body is being read.
      const { ask, fetch } = await build(
        (_url, init) => {
          const body = new ReadableStream<Uint8Array>({
            start(controller) {
              (init.signal as AbortSignal | undefined)?.addEventListener("abort", () =>
                controller.error((init.signal as AbortSignal).reason),
              );
            },
          });
          return new Response(body, { status });
        },
        { timeoutMs: 40 },
      );
      expect((await failure(() => ask(units, []))).reason).toBe("translatorUnavailable");
      expect(fetch).toHaveBeenCalledTimes(1);
    },
    2000,
  );
  it("AC8 a daily-cap refusal does not move the global not-before (only 429 and 503 do)", async () => {
    const gate = stubGate({
      reserveCall: vi.fn(async () => ({
        ok: false as const,
        reason: "translatorDailyCapReached" as const,
        retryAfter: NEXT_PACIFIC_MIDNIGHT,
      })),
    });
    const { ask } = await build(() => geminiValid(wire(units)), { gate });
    await failure(() => ask(units, []));
    expect(gate.setNotBefore).not.toHaveBeenCalled();
  });
});
