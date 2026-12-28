// Shared by the S-034 tests: fixtures with INVENTED lyrics, a fake `fetch` (no network), the
// token, request builders and a stand-in for Next's `after()` that runs only when drained.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const FIXTURES = join(process.cwd(), "tests", "fixtures", "songs");
const json = <T>(name: string): T => JSON.parse(readFileSync(join(FIXTURES, name), "utf8")) as T;

export const VIDEO = "abcDEF12_-x";
export const VIDEO_2 = "zzzZZZ99_-y";
export const VIDEO_URL = `https://www.youtube.com/watch?v=${VIDEO}`;
export const LRCLIB_ID = 9001;

export const oembedFixture = json<{ title: string; author_name: string }>(`oembed-${VIDEO}.json`);
export const lrclibFixture = json<{
  id: number;
  trackName: string;
  artistName: string;
  duration: number;
  syncedLyrics: string | null;
}>(`lrclib-${LRCLIB_ID}.json`);
/** The golden `source.json`, captured from the pre-refactor `song-ingest` (fetchedAt frozen). */
export const golden = json<Record<string, unknown>>("golden-source.json");
export const GOLDEN_FETCHED_AT = new Date(golden.fetchedAt as string);

/** Every distinct invented lyric line, to prove none of them leaks. */
export const LYRICS = [
  "Lantern on the quiet shore",
  "Carry me where rivers run",
  "Hold the morning in your hands",
  "Rest beside the open sea",
];
/** Invented Spanish mirror of LYRICS, used by the publish tests. */
export const SPANISH = new Map([
  ["Lantern on the quiet shore", "Un farol en la orilla tranquila"],
  ["Carry me where rivers run", "Llévame por donde corren los ríos"],
  ["Hold the morning in your hands", "Sostén la mañana en tus manos"],
  ["Rest beside the open sea", "Descansa junto al mar abierto"],
]);

export const TOKEN = "test-token-".padEnd(40, "x");
export const WRONG_TOKEN = "wrong-token".padEnd(40, "y");

// ---- fake fetch -----------------------------------------------------------------------------

const LRCLIB_SEARCH = "https://lrclib.net/api/search?";
type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;
export type FetchCall = { url: string; headers: Record<string, string> };

const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
export { reply };

/** A fetch that answers YouTube oEmbed and LRCLIB from the fixtures unless told otherwise. */
export function fakeFetch(
  over: { oembed?: Handler; lrclib?: Handler; lrclibDelayMs?: number } = {},
) {
  const calls: FetchCall[] = [];
  const state = { inflight: 0, maxInflight: 0 };
  const lrclibOk: Handler = (url) => {
    const id = Number(url.split("/").pop());
    return reply({ ...lrclibFixture, id });
  };
  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push({ url, headers: Object.fromEntries(new Headers(init?.headers).entries()) });
    if (url.startsWith("https://www.youtube.com/oembed"))
      return (over.oembed ?? (() => reply(oembedFixture)))(url, init);
    if (url.startsWith("https://lrclib.net/api/get/") || url.startsWith(LRCLIB_SEARCH)) {
      state.inflight += 1;
      state.maxInflight = Math.max(state.maxInflight, state.inflight);
      try {
        if (over.lrclibDelayMs) await new Promise((r) => setTimeout(r, over.lrclibDelayMs));
        return await (over.lrclib ?? lrclibOk)(url, init);
      } finally {
        state.inflight -= 1;
      }
    }
    throw new Error(`Unexpected request to ${url}`);
  };
  return {
    fetch,
    calls,
    oembedCalls: () => calls.filter((c) => c.url.startsWith("https://www.youtube.com/oembed")),
    lrclibCalls: () => calls.filter((c) => c.url.startsWith("https://lrclib.net/")),
    maxLrclibInflight: () => state.maxInflight,
  };
}

export const lrclibWith = (over: Partial<typeof lrclibFixture>) => () =>
  reply({ ...lrclibFixture, ...over });
/** A fetch that never answers until its signal aborts (a timeout or a hang). */
export const hang: Handler = (_url, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
  });

// ---- stand-in for next/server `after` -------------------------------------------------------

const jobs: (() => unknown)[] = [];
/** Used by `vi.mock("next/server")`: queues the work so tests decide when it runs. */
export function after(task: unknown) {
  jobs.push(typeof task === "function" ? (task as () => unknown) : () => task);
}
/** Runs and awaits every queued job (including jobs queued meanwhile). */
export async function drain() {
  while (jobs.length) await Promise.all(jobs.splice(0).map((job) => job()));
}
export const queuedJobs = () => jobs.length;

// ---- requests -------------------------------------------------------------------------------

const BASE = "http://localhost:3000";
export function postRequest(body: unknown, token: string | null = TOKEN, raw = false) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token !== null) headers.authorization = `Bearer ${token}`;
  return new Request(`${BASE}/api/songs`, {
    method: "POST",
    headers,
    body: raw ? (body as string) : JSON.stringify(body),
  });
}
export function getRequest(id: string, token: string | null = TOKEN) {
  const headers: Record<string, string> = {};
  if (token !== null) headers.authorization = `Bearer ${token}`;
  return new Request(`${BASE}/api/songs/${id}`, { headers });
}
export const idContext = (id: string) => ({ params: Promise.resolve({ id }) });

/** The smallest valid add-song body. */
export const addBody = (extra: Record<string, unknown> = {}) => ({
  youtubeUrl: VIDEO_URL,
  lrclibId: LRCLIB_ID,
  ...extra,
});

// ---- log capture ----------------------------------------------------------------------------

/** Everything written to the console while `run` executes, as one string. */
export async function captureLogs(run: () => Promise<void>): Promise<string> {
  const { vi } = await import("vitest");
  const seen: string[] = [];
  const spies = (["log", "info", "warn", "error", "debug"] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      seen.push(
        args
          .map((a) => (a instanceof Error ? `${a.message}\n${a.stack}` : (JSON.stringify(a) ?? "")))
          .join(" "),
      );
    }),
  );
  try {
    await run();
  } finally {
    for (const s of spies) s.mockRestore();
  }
  return seen.join("\n");
}
