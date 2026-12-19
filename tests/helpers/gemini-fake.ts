// Shared by the S-035 tests. INVENTED lyrics only, a fake Gemini `fetch` with canned answers,
// and typed lazy loaders that document the contract T2-T4 must meet. No test using this file
// may reach the real Gemini API: any request to another host is answered by `fakeFetch`
// (which throws on unknown hosts), never by the network.
import {
  fakeFetch,
  lrclibFixture,
  reply,
  SPANISH,
  VIDEO,
  VIDEO_2,
  type FetchCall,
} from "./songs-api";

export { VIDEO, VIDEO_2, SPANISH };

export const GEMINI_HOST = "generativelanguage.googleapis.com";
export const DUMMY_KEY = "AIzaDUMMY-not-a-real-key-0000000000000";
/** Appears in every canned Google error body: it must never reach a log or an answer. */
export const BODY_MARKER = "FAKE-GOOGLE-BODY-MARKER";
export const NOW = new Date("2026-12-19T20:00:00.000Z"); // 12:00 in Pacific time
/** Next midnight in Pacific time after NOW (PST = UTC-8 in December). */
export const NEXT_PACIFIC_MIDNIGHT = new Date("2026-12-20T08:00:00.000Z");

// ---- invented song with a glossary term ("Lord" must become "Señor") ------------------------

export const LORD_LRCLIB_ID = 9002;
export const LORD_LYRICS = [
  "Praise the Lord of the harbor lights",
  "Sing it over the sleeping town",
];
export const LORD_SPANISH = new Map([
  [LORD_LYRICS[0], "Alaba al Señor de las luces del puerto"],
  [LORD_LYRICS[1], "Cántalo sobre el pueblo dormido"],
]);
/** Same line with the glossary term translated wrongly. */
export const LORD_WRONG_ES = "Alaba al Dueño de las luces del puerto";
const LORD_PAIRS = new Map<string, [string, string][]>([
  [
    LORD_LYRICS[0],
    [
      ["Praise the Lord", "Alaba al Señor"],
      ["of the harbor lights", "de las luces del puerto"],
    ],
  ],
]);
export const LORD_SYNCED =
  "[00:05.00]Praise the Lord of the harbor lights\n[00:09.50]Sing it over the sleeping town\n[00:14.00]Praise the Lord of the harbor lights";

export const spanishOf = (textEn: string) => SPANISH.get(textEn) ?? LORD_SPANISH.get(textEn)!;

/** The LRCLIB answer for id 9001 (fixture) or 9002 (the glossary song). */
export function lrclibByIdentifier(url: string) {
  const id = Number(url.split("/").pop());
  return id === LORD_LRCLIB_ID
    ? reply({ ...lrclibFixture, id, trackName: "Invented Harbor Song", syncedLyrics: LORD_SYNCED })
    : reply({ ...lrclibFixture, id });
}

// ---- canned Gemini answers ------------------------------------------------------------------

export type Unit = { ref: string; textEn: string };
export type GeminiLine = {
  ref: string;
  textEs: string;
  phrasePairs: { en: string; es: string }[];
};

/** A correct line for a unit (two pairs for the Lord line, one pair for the rest). */
export function validLine(u: Unit): GeminiLine {
  const es = spanishOf(u.textEn);
  const pairs = LORD_PAIRS.get(u.textEn) ?? [[u.textEn, es] as [string, string]];
  return { ref: u.ref, textEs: es, phrasePairs: pairs.map(([en, e]) => ({ en, es: e })) };
}
export const validLines = (units: Unit[]) => units.map(validLine);

/** Gemini's REST answer carrying `text` as the model output. */
export const candidate = (text: string, finishReason = "STOP") =>
  reply({
    candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason, index: 0 }],
    usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 80, totalTokenCount: 200 },
    modelVersion: "gemini-3.8-flash",
  });
export const answerOf = (lines: GeminiLine[], finishReason = "STOP") =>
  candidate(JSON.stringify({ lines }), finishReason);
export const geminiValid = (units: Unit[]) => answerOf(validLines(units));

// Broken answers (each fails exactly one rule of the shared validators).
export const missingLine = (units: Unit[]) => answerOf(validLines(units).slice(1));
export const brokenReconstruction = (units: Unit[]) =>
  answerOf(
    validLines(units).map((l, i) =>
      i === 0 ? { ...l, phrasePairs: [{ en: "Something else entirely", es: l.textEs }] } : l,
    ),
  );
export const wrongGlossary = (units: Unit[]) =>
  answerOf(
    validLines(units).map((l) =>
      l.textEs === LORD_SPANISH.get(LORD_LYRICS[0])
        ? {
            ...l,
            textEs: LORD_WRONG_ES,
            phrasePairs: [
              { en: "Praise the Lord", es: "Alaba al Dueño" },
              { en: "of the harbor lights", es: "de las luces del puerto" },
            ],
          }
        : l,
    ),
  );
export const notJson = () => candidate(`Sure! Here is your translation. ${BODY_MARKER}`);
export const maxTokens = () => candidate('{"lines":[{"ref":"1","textEs":"Un fa', "MAX_TOKENS");
export const recitation = () => candidate("", "RECITATION");
export const safetyStop = () => candidate("", "SAFETY");

// Error answers from Google. Every body carries BODY_MARKER.
const errorBody = (code: number, status: string, details: unknown[] = []) => ({
  error: { code, status, message: `${BODY_MARKER} ${status}`, details },
});
export const retryInfo429 = (seconds: number) =>
  reply(
    errorBody(429, "RESOURCE_EXHAUSTED", [
      { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: `${seconds}s` },
    ]),
    429,
  );
export const retryAfterHeader429 = (seconds: number) =>
  reply(errorBody(429, "RESOURCE_EXHAUSTED"), 429, { "retry-after": String(seconds) });
export const dailyQuota429 = () =>
  reply(
    errorBody(429, "RESOURCE_EXHAUSTED", [
      {
        "@type": "type.googleapis.com/google.rpc.QuotaFailure",
        violations: [
          { quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quotaMetric: "x" },
        ],
      },
    ]),
    429,
  );
export const bare429 = () => new Response("", { status: 429 });
export const unavailable503 = () => reply(errorBody(503, "UNAVAILABLE"), 503);
export const denied403 = () => reply(errorBody(403, "PERMISSION_DENIED"), 403);

// ---- fake fetch that also speaks "Gemini" ---------------------------------------------------

export type GeminiCall = FetchCall & {
  method: string;
  body: string;
  /** Units found in the request: `{ref, textEn}` objects, refs are the local indexes sent. */
  units: Unit[];
  /** 1-based number of this Gemini call. */
  n: number;
};
export type Responder = (call: GeminiCall) => Response | Promise<Response>;

/** Finds `{"ref":"1","textEn":"…"}` objects in the request, however the prompt wraps them. */
export function unitsIn(body: string): Unit[] {
  const strings: string[] = [body];
  const walk = (v: unknown) => {
    if (typeof v === "string") strings.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  try {
    walk(JSON.parse(body));
  } catch {
    /* not JSON: the raw text is scanned */
  }
  const re = /"ref"\s*:\s*"([^"]+)"\s*,\s*"textEn"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
  for (const text of strings) {
    const found = [...text.matchAll(re)].map((m) => ({
      ref: m[1],
      textEn: JSON.parse(`"${m[2]}"`) as string,
    }));
    if (found.length) return found;
  }
  return [];
}

/** Answers oEmbed + LRCLIB like `fakeFetch` and every Gemini request through `respond`. */
export function geminiFake(respond: Responder = (c) => geminiValid(c.units)) {
  const base = fakeFetch({ lrclib: lrclibByIdentifier });
  const geminiCalls: GeminiCall[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input instanceof Request ? input.url : input);
    if (new URL(url).hostname !== GEMINI_HOST) return base.fetch(input, init);
    const body = typeof init?.body === "string" ? init.body : "";
    const call: GeminiCall = {
      url,
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      method: init?.method ?? "GET",
      body,
      units: unitsIn(body),
      n: geminiCalls.length + 1,
    };
    geminiCalls.push(call);
    return respond(call);
  };
  return { fetch, geminiCalls, base };
}

export function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

// ---- the contract T2-T4 must meet, as typed lazy loaders ------------------------------------
// Loaders import at call time so a missing module fails only the tests that need it (RED for the
// right reason) instead of the whole file. T2-T4 may replace them with static imports.

type Phrase = { en: string; es: string };
export type Translation = { ref: string; textEs: string; phrasePairs: Phrase[] };
export type DomainUnit = { ref: string; n: number; textEn: string };
export type Ask = (
  units: DomainUnit[],
  feedback: string[],
) => Promise<{
  translations: Translation[];
  model: string;
  usage: { inputTokens: number; outputTokens: number; costUsd: number };
}>;
export type TranslatorReason =
  | "translationInvalid"
  | "translatorQuotaExceeded"
  | "translatorUnavailable"
  | "translatorDailyCapReached"
  | "translationInterrupted";
export type ReserveResult =
  | { ok: true }
  | {
      ok: false;
      reason: "translatorQuotaExceeded" | "translatorDailyCapReached";
      retryAfter: Date;
    };
export type TranslatorGate = {
  /** Serial queue: one task at a time, the next one starts at least 6 s after the previous. */
  run<T>(task: () => Promise<T>): Promise<T>;
  /** Checks the global not-before, then reserves one call of the daily cap (before the fetch). */
  reserveCall(): Promise<ReserveResult>;
  /** Never moves the global not-before earlier. */
  setNotBefore(until: Date): Promise<void>;
};
export type GeminiConfig = { apiKey: string; model: string; cap: number };

const load = <T>(path: string) => import(/* @vite-ignore */ path) as Promise<T>;

export const loadGemini = () =>
  load<{
    geminiTranslator(options: {
      apiKey: string;
      model: string;
      fetch?: typeof fetch;
      now?: () => Date;
      gate: TranslatorGate;
      timeoutMs?: number;
    }): Ask;
    TranslatorError: new (
      reason: TranslatorReason,
      notBefore?: Date,
    ) => Error & {
      reason: TranslatorReason;
      notBefore?: Date;
    };
  }>("@/server/services/songs/gemini");
export const loadPrompt = () =>
  load<{ PROMPT_VERSION: string }>("@/server/services/songs/gemini-prompt");
export const loadGate = () =>
  load<{
    translatorGate: TranslatorGate;
    resetTranslatorGateForTests(options?: { gapMs?: number }): void;
    pacificDay(at: Date): string;
    nextPacificMidnight(at: Date): Date;
    GAP_MS: number;
  }>("@/server/services/songs/translator-gate");
export const loadAuto = () =>
  load<{
    geminiConfig(env?: Record<string, string | undefined>): GeminiConfig | null;
    runAutoTranslation(videoId: string): Promise<void>;
  }>("@/server/services/songs/auto-translation");
export const loadUsage = () =>
  load<{
    reserveDailyCall(day: string, cap: number): Promise<boolean>;
    getNotBefore(): Promise<Date | null>;
    pushNotBefore(until: Date): Promise<void>;
  }>("@/server/repositories/translator-usage");
export const loadClaims = () =>
  load<{
    claimTranslation(videoId: string, now: Date, staleBefore: Date): Promise<number | null>;
    finishTranslation(videoId: string, attempt: number, reason: TranslatorReason): Promise<boolean>;
  }>("@/server/repositories/song-ingestions");
export const loadBuild = () =>
  load<{
    assembleSong(source: unknown, translation: unknown, glossary: unknown): Record<string, unknown>;
    SongNotPublishable: new (...a: never[]) => Error & { problems: string[] };
    lineVerses(source: unknown): DomainUnit[];
  }>("@/server/domain/song-build");
export const loadGlossary = () =>
  load<{ loadGlossary(): Promise<{ en: string; es: string[] }[]> }>("@/server/domain/glossary");
export const loadDomainTranslation = () =>
  load<{
    problemsOf(verse: DomainUnit, t: Translation | undefined, glossary: unknown): string[];
  }>("@/server/domain/translation");
export const loadTranslationRoute = () =>
  load<{ POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> }>(
    "@/app/api/songs/[id]/translation/route",
  );
export const loadSongsRepo = () =>
  load<{
    publishSong(song: unknown, options?: { insertOnly?: boolean }): Promise<{ written: boolean }>;
  }>("@/server/repositories/songs");
