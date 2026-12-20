// S-037: the LRCLIB Retry-After deadline lives in MongoDB (`rate_limits`), so a new process, the
// API and the CLI all honor the same wait. "New process" = `resetLrclibBackoffForTests()` (memory
// cleared) while the stored document stays. No network: every fetch is a fake.
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/songs/[id]/route";
import { POST } from "@/app/api/songs/route";
import { getDb } from "@/server/db/client";
import { raiseLrclibNotBefore, readLrclibNotBefore } from "@/server/repositories/rate-limits";
import { fetchSongSource, resetLrclibBackoffForTests } from "@/server/services/songs/sources";
import { ingestSongToFile } from "../../scripts/content/lib/songs";
import { setupTestDb } from "../helpers/db";
import {
  GOLDEN_FETCHED_AT,
  LRCLIB_ID,
  LYRICS,
  TOKEN,
  VIDEO,
  VIDEO_2,
  VIDEO_URL,
  addBody,
  captureLogs,
  drain,
  fakeFetch,
  getRequest,
  idContext,
  postRequest,
  reply,
} from "../helpers/songs-api";

// Next's after() only works inside a request: the stand-in queues the work until `drain()`.
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (await import("../helpers/songs-api")).after,
}));

setupTestDb();

const NOW = GOLDEN_FETCHED_AT.getTime();
const SECOND = 1000;
const ID = "lrclib:notBefore";

let saved: string | undefined;
let dir: string;
beforeEach(async () => {
  resetLrclibBackoffForTests();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(GOLDEN_FETCHED_AT);
  saved = process.env.SONGS_API_TOKEN;
  process.env.SONGS_API_TOKEN = TOKEN;
  dir = await mkdtemp(join(tmpdir(), "s037-"));
});
afterEach(async () => {
  await drain();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  if (saved === undefined) delete process.env.SONGS_API_TOKEN;
  else process.env.SONGS_API_TOKEN = saved;
  await rm(dir, { recursive: true, force: true });
});

const limits = async () =>
  (await getDb()).collection<{ _id: string; until?: unknown }>("rate_limits");
const stored = async () => (await limits()).findOne({ _id: ID });
const store = async (until: Date | string) =>
  (await limits()).insertOne({ _id: ID, until } as never);
const tooLong = () =>
  fakeFetch({ lrclib: () => reply("slow down", 429, { "retry-after": "120" }) });

/** Installs the fake fetch as the global `fetch` the services use. */
function network(f = fakeFetch()) {
  vi.stubGlobal("fetch", f.fetch);
  return f;
}
const add = (body: unknown = addBody()) => POST(postRequest(body, TOKEN));
const record = async (id = VIDEO) =>
  (await getDb()).collection("song_ingestions").findOne({ _id: id as never });
async function status(id = VIDEO) {
  const res = await GET(getRequest(id, TOKEN), idContext(id));
  return (await res.json()) as Record<string, unknown>;
}
const opts = (f: ReturnType<typeof fakeFetch>) => ({
  fetch: f.fetch,
  timeoutMs: 1000,
  random: () => 0,
});

describe("S-037 AC1 the wait survives a new process", () => {
  it("AC1 a 429 with Retry-After is stored; after a 'restart' no LRCLIB call goes out", async () => {
    await fetchSongSource(VIDEO, LRCLIB_ID, opts(tooLong()));
    expect((await stored())?.until).toEqual(new Date(NOW + 120 * SECOND));

    resetLrclibBackoffForTests(); // a new process has no memory
    vi.setSystemTime(new Date(NOW + 60 * SECOND));
    const ok = fakeFetch();
    const result = await fetchSongSource(VIDEO, 9002, opts(ok));
    expect(result).toEqual({
      ok: false,
      reason: "lyricsUnavailable",
      retryAtMs: NOW + 120 * SECOND,
    });
    expect(ok.lrclibCalls()).toHaveLength(0);
  });
  it("AC1 a 503 without Retry-After stores the 60 s default", async () => {
    const f = fakeFetch({ lrclib: () => reply("down", 503) });
    await fetchSongSource(VIDEO, LRCLIB_ID, opts(f));
    expect((await stored())?.until).toEqual(new Date(NOW + 60 * SECOND));
  });
  it("AC1 through the API the song ends failed/lyricsUnavailable with zero LRCLIB calls", async () => {
    await store(new Date(NOW + 90 * SECOND));
    const f = network();
    expect((await add()).status).toBe(202);
    await drain();
    expect(f.lrclibCalls()).toHaveLength(0);
    expect(await status()).toEqual({
      songId: VIDEO,
      status: "failed",
      reason: "lyricsUnavailable",
    });
    expect((await record())?.status).toBe("failed");
  });
});

describe("S-037 AC2 both entry points share the deadline", () => {
  it("AC2 set by the API, the CLI honors it and does not call LRCLIB", async () => {
    network(tooLong());
    await add();
    await drain();
    expect(await status()).toMatchObject({ status: "failed", reason: "lyricsUnavailable" });
    expect(await stored()).not.toBeNull();

    resetLrclibBackoffForTests();
    const ok = fakeFetch();
    await expect(
      ingestSongToFile(VIDEO_URL, String(LRCLIB_ID), { dir, fetch: ok.fetch }),
    ).rejects.toThrow(/lyricsUnavailable/);
    expect(ok.lrclibCalls()).toHaveLength(0);
  });
  it("AC2 set by the CLI, the API honors it and does not call LRCLIB", async () => {
    await expect(
      ingestSongToFile(VIDEO_URL, String(LRCLIB_ID), { dir, fetch: tooLong().fetch }),
    ).rejects.toThrow(/try again in/);
    expect(await stored()).not.toBeNull();

    resetLrclibBackoffForTests();
    const ok = network();
    await add(addBody({ youtubeUrl: `https://www.youtube.com/watch?v=${VIDEO_2}` }));
    await drain();
    expect(ok.lrclibCalls()).toHaveLength(0);
    expect(await status(VIDEO_2)).toEqual({
      songId: VIDEO_2,
      status: "failed",
      reason: "lyricsUnavailable",
    });
  });
});

describe("S-037 AC3 the CLI says how long to wait", () => {
  it("AC3 the refusal names the time left in a human unit and holds no lyric text", async () => {
    await store(new Date(NOW + 125 * SECOND));
    const ok = fakeFetch();
    const failure = await ingestSongToFile(VIDEO_URL, String(LRCLIB_ID), {
      dir,
      fetch: ok.fetch,
    }).then(
      () => null,
      (e: Error) => e,
    );
    expect(failure).toBeInstanceOf(Error);
    expect(failure!.message).toBe(
      "Song not ingested: LRCLIB asked to wait, try again in 2 min 5 s (lyricsUnavailable)",
    );
    for (const line of LYRICS) expect(failure!.message).not.toContain(line);
    expect(ok.lrclibCalls()).toHaveLength(0);
    expect(await readdir(dir)).toEqual([]); // nothing written
  });
  it("AC3 a plain LRCLIB failure keeps its old message (no wait advice)", async () => {
    const f = fakeFetch({ lrclib: () => reply("boom", 500) });
    await expect(
      ingestSongToFile(VIDEO_URL, String(LRCLIB_ID), { dir, fetch: f.fetch }),
    ).rejects.toThrow(
      "Song not ingested: LRCLIB did not answer, try again later (lyricsUnavailable)",
    );
  });
});

describe("S-037 AC4 wait over, normal again", () => {
  it("AC4 a stored deadline in the past makes exactly one LRCLIB call and succeeds", async () => {
    await store(new Date(NOW - 1));
    const f = fakeFetch();
    const result = await fetchSongSource(VIDEO, LRCLIB_ID, opts(f));
    expect(result.ok).toBe(true);
    expect(f.lrclibCalls()).toHaveLength(1);
  });
  it("AC4 the deadline passing while the process runs unblocks the next call", async () => {
    await fetchSongSource(VIDEO, LRCLIB_ID, opts(tooLong()));
    resetLrclibBackoffForTests();
    vi.setSystemTime(new Date(NOW + 121 * SECOND));
    const f = fakeFetch();
    expect((await fetchSongSource(VIDEO, LRCLIB_ID, opts(f))).ok).toBe(true);
    expect(f.lrclibCalls()).toHaveLength(1);
  });
  it("AC4 still one request at a time", async () => {
    await store(new Date(NOW - 1));
    const f = fakeFetch({ lrclibDelayMs: 20 });
    const results = await Promise.all([
      fetchSongSource(VIDEO, 9001, opts(f)),
      fetchSongSource(VIDEO, 9002, opts(f)),
      fetchSongSource(VIDEO, 9003, opts(f)),
    ]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(f.maxLrclibInflight()).toBe(1);
  });
});

describe("S-037 AC5 missing or unreadable record", () => {
  it("AC5 a missing document means no wait", async () => {
    expect(await stored()).toBeNull();
    const f = fakeFetch();
    expect((await fetchSongSource(VIDEO, LRCLIB_ID, opts(f))).ok).toBe(true);
    expect(f.lrclibCalls()).toHaveLength(1);
  });
  it("AC5 an until that is not a date does not crash: no extra wait, one log line, no lyrics", async () => {
    await store("garbage");
    const f = fakeFetch();
    let result: Awaited<ReturnType<typeof fetchSongSource>> | undefined;
    const logs = await captureLogs(async () => {
      result = await fetchSongSource(VIDEO, LRCLIB_ID, opts(f));
    });
    expect(result?.ok).toBe(true);
    expect(f.lrclibCalls()).toHaveLength(1);
    expect(logs.match(/\[lrclib\] deadline store unreadable/g)).toHaveLength(1);
    for (const line of LYRICS) expect(logs).not.toContain(line);
  });
  it("AC5 through the CLI an unreadable record still ingests", async () => {
    await store("garbage");
    await captureLogs(async () => {
      await ingestSongToFile(VIDEO_URL, String(LRCLIB_ID), { dir, fetch: fakeFetch().fetch });
    });
    expect(await readdir(join(dir, VIDEO))).toEqual(["source.json"]);
  });
});

describe("S-037 AC6 never earlier, never in git", () => {
  it("AC6 a shorter deadline raised later never moves the stored one earlier", async () => {
    const later = new Date(NOW + 600 * SECOND);
    await raiseLrclibNotBefore(later);
    await raiseLrclibNotBefore(new Date(NOW + 5 * SECOND));
    expect((await stored())?.until).toEqual(later);
    expect(await readLrclibNotBefore()).toEqual(later);
    await raiseLrclibNotBefore(new Date(NOW + 900 * SECOND));
    expect(await readLrclibNotBefore()).toEqual(new Date(NOW + 900 * SECOND));
  });
  it("AC6 concurrent raises keep the latest", async () => {
    await Promise.all(
      [30, 600, 5, 120, 300].map((s) => raiseLrclibNotBefore(new Date(NOW + s * SECOND))),
    );
    expect(await readLrclibNotBefore()).toEqual(new Date(NOW + 600 * SECOND));
  });
  it("AC5 the repository reads a missing record as null and a non-date until as an error", async () => {
    expect(await readLrclibNotBefore()).toBeNull();
    await store("garbage");
    await expect(readLrclibNotBefore()).rejects.toThrow();
  });
  it("AC6 a 429 shorter than the stored deadline (another process raced) keeps the stored one", async () => {
    await fetchSongSource(VIDEO, LRCLIB_ID, opts(tooLong())); // stores NOW + 120 s
    await raiseLrclibNotBefore(new Date(NOW + 5 * SECOND));
    expect((await stored())?.until).toEqual(new Date(NOW + 120 * SECOND));
  });
  it("AC6 the stored document holds only the time", async () => {
    await fetchSongSource(VIDEO, LRCLIB_ID, opts(tooLong()));
    const doc = (await stored())!;
    expect(Object.keys(doc).sort()).toEqual(["_id", "until"]);
    expect(JSON.stringify(doc)).not.toContain(LYRICS[0]);
  });
  it("AC6 a refused CLI run writes no file", async () => {
    await store(new Date(NOW + 30 * SECOND));
    await ingestSongToFile(VIDEO_URL, String(LRCLIB_ID), { dir, fetch: fakeFetch().fetch }).catch(
      () => undefined,
    );
    expect(await readdir(dir)).toEqual([]);
  });
});
