// Environment and calendar rules shared by the Gemini adapter and the translator gate (ADR-0011).
// Pure: no I/O besides a config warning that never prints the rejected value.

/** The only models the app may call: free-tier text models (ADR-0011). */
export const ALLOWED_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite"] as const;
export const DEFAULT_MODEL = "gemini-3.8-flash";
export const DEFAULT_DAILY_CAP = 20;

export type GeminiConfig = { apiKey: string; model: string; cap: number };

export const isAllowedModel = (model: string) =>
  (ALLOWED_MODELS as readonly string[]).includes(model);

/**
 * Reads `GEMINI_LYRICS_OPT_IN`, `GEMINI_API_KEY`, `GEMINI_MODEL` and `GEMINI_DAILY_CALL_CAP`. Null
 * means "no automatic attempt": no opt-in, no key (the kill switch) or a cap of 0. The opt-in must
 * be exactly `yes` (case-sensitive): the owner sets it only after recording the licensing decision
 * (publisher permission or an accepted risk) in the story, so a key alone never sends a lyric line. A model outside the allow-list falls back to
 * the default; an invalid cap falls back to 20. Neither the key nor the rejected value is printed.
 */
export function geminiConfig(
  env: Record<string, string | undefined> = process.env,
): GeminiConfig | null {
  if (env.GEMINI_LYRICS_OPT_IN !== "yes") return null;
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const rawCap = env.GEMINI_DAILY_CALL_CAP?.trim();
  const cap = rawCap && /^\d+$/.test(rawCap) ? Number(rawCap) : DEFAULT_DAILY_CAP;
  if (cap === 0) return null;

  const rawModel = env.GEMINI_MODEL?.trim();
  let model = DEFAULT_MODEL;
  if (rawModel) {
    if (isAllowedModel(rawModel)) model = rawModel;
    else console.warn("[songs-translate] GEMINI_MODEL is not an allowed model, using the default");
  }
  return { apiKey, model, cap };
}

const PACIFIC = "America/Los_Angeles";

/** Calendar date in Pacific time (`YYYY-MM-DD`): the free-tier daily quota resets at its midnight. */
export const pacificDay = (at: Date) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: PACIFIC,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);

/** The first instant after `at` whose Pacific wall-clock time is 00:00. */
export function nextPacificMidnight(at: Date): Date {
  const [y, m, d] = pacificDay(at).split("-").map(Number);
  const wallAsUtc = (instant: Date) => {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: PACIFIC,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
      })
        .formatToParts(instant)
        .map((p) => [p.type, Number(p.value)]),
    );
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  };
  // Midnight of the next Pacific day, as if it were UTC, corrected by the zone offset (twice, so a
  // daylight-saving change between the guess and the answer converges).
  const target = Date.UTC(y, m - 1, d + 1, 0, 0, 0);
  let guess = target;
  for (let i = 0; i < 2; i++) guess = target - (wallAsUtc(new Date(guess)) - guess);
  return new Date(guess);
}
