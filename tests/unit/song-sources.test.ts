import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchSongSource, resetLrclibBackoffForTests } from "@/server/services/songs/sources";
import {
  GOLDEN_FETCHED_AT,
  LRCLIB_ID,
  VIDEO,
  VIDEO_URL,
  fakeFetch,
  golden,
  hang,
  lrclibWith,
  reply,
} from "../helpers/songs-api";

beforeEach(() => {
  resetLrclibBackoffForTests();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(GOLDEN_FETCHED_AT);
});
afterEach(() => vi.useRealTimers());

const roundTrip = (v: unknown) => JSON.parse(JSON.stringify(v));

describe("S-034 AC11 fetchSongSource is the one fetch+parse path", () => {
  it("AC11 builds exactly the pre-refactor source.json (golden) from a link", async () => {
    const f = fakeFetch();
    const result = await fetchSongSource(VIDEO_URL, LRCLIB_ID, { fetch: f.fetch, timeoutMs: 1000 });
    expect(result.ok).toBe(true);
    if (result.ok) expect(roundTrip(result.source)).toEqual(golden);
  });
  it("AC11 accepts a bare video id too (the worker passes the id)", async () => {
    const f = fakeFetch();
    const result = await fetchSongSource(VIDEO, LRCLIB_ID, { fetch: f.fetch, timeoutMs: 1000 });
    expect(result.ok && roundTrip(result.source)).toEqual(golden);
  });
});

describe("S-034 AC7/AC8 failures map to reason codes, never to lyrics", () => {
  it.each([
    ["LRCLIB 404", () => reply({ code: 404, name: "TrackNotFound" }, 404), "lyricsNotFound"],
    ["no synced lyrics", lrclibWith({ syncedLyrics: null }), "lyricsNotFound"],
    [
      "synced lyrics with no lines",
      lrclibWith({ syncedLyrics: "[ar:Nobody]\n[00:01.00]" }),
      "lyricsNotFound",
    ],
    ["LRCLIB 500", () => reply("boom", 500), "lyricsUnavailable"],
    ["LRCLIB body that is not JSON", () => reply("<html>", 200), "lyricsUnavailable"],
    ["LRCLIB body of the wrong shape", () => reply({ id: "x" }, 200), "lyricsUnavailable"],
  ])("AC7 %s -> %s", async (_name, lrclib, reason) => {
    const f = fakeFetch({ lrclib });
    const result = await fetchSongSource(VIDEO, LRCLIB_ID, { fetch: f.fetch, timeoutMs: 1000 });
    expect(result).toEqual({ ok: false, reason });
  });
  it("AC7 a network error from LRCLIB is lyricsUnavailable", async () => {
    const f = fakeFetch({
      lrclib: () => {
        throw new TypeError("fetch failed");
      },
    });
    expect(await fetchSongSource(VIDEO, LRCLIB_ID, { fetch: f.fetch, timeoutMs: 1000 })).toEqual({
      ok: false,
      reason: "lyricsUnavailable",
    });
  });
  it("AC7 an LRCLIB call that hangs ends at the timeout as lyricsUnavailable", async () => {
    const f = fakeFetch({ lrclib: hang });
    expect(await fetchSongSource(VIDEO, LRCLIB_ID, { fetch: f.fetch, timeoutMs: 30 })).toEqual({
      ok: false,
      reason: "lyricsUnavailable",
    });
  });
  it.each([401, 403, 404, 500])("AC8 oEmbed %i is videoUnavailable", async (status) => {
    const f = fakeFetch({ oembed: () => reply("nope", status) });
    expect(await fetchSongSource(VIDEO, LRCLIB_ID, { fetch: f.fetch, timeoutMs: 1000 })).toEqual({
      ok: false,
      reason: "videoUnavailable",
    });
  });
  it("AC8 an oEmbed call that hangs ends at the timeout as videoUnavailable", async () => {
    const f = fakeFetch({ oembed: hang });
    expect(await fetchSongSource(VIDEO, LRCLIB_ID, { fetch: f.fetch, timeoutMs: 30 })).toEqual({
      ok: false,
      reason: "videoUnavailable",
    });
  });
  it("AC8 asks YouTube first and does not call LRCLIB when the video is unavailable", async () => {
    const f = fakeFetch({ oembed: () => reply("nope", 404) });
    await fetchSongSource(VIDEO, LRCLIB_ID, { fetch: f.fetch, timeoutMs: 1000 });
    expect(f.lrclibCalls()).toHaveLength(0);
  });
});

describe("S-034 licensing A1-A4: how LRCLIB is called", () => {
  it("A4 sends one GET /api/get/{id} per source and nothing else to LRCLIB", async () => {
    const f = fakeFetch();
    await fetchSongSource(VIDEO, LRCLIB_ID, { fetch: f.fetch, timeoutMs: 1000 });
    expect(f.lrclibCalls().map((c) => c.url)).toEqual([`https://lrclib.net/api/get/${LRCLIB_ID}`]);
    expect(f.oembedCalls()).toHaveLength(1);
  });
  it("A3 identifies the app with a User-Agent with the project page link and no email", async () => {
    const f = fakeFetch();
    await fetchSongSource(VIDEO, LRCLIB_ID, { fetch: f.fetch, timeoutMs: 1000 });
    const agent = f.lrclibCalls()[0].headers["user-agent"];
    expect(agent).toMatch(/^bible-melody\/\d/);
    expect(agent).not.toContain("@");
    expect(agent).toContain("(+https://github.com/Santiscano/bible-melody)");
  });
  it("A1 never has two LRCLIB calls in flight, even when sources are fetched together", async () => {
    const f = fakeFetch({ lrclibDelayMs: 25 });
    const opts = { fetch: f.fetch, timeoutMs: 1000 };
    const results = await Promise.all([
      fetchSongSource(VIDEO, 9001, opts),
      fetchSongSource(VIDEO, 9002, opts),
      fetchSongSource(VIDEO, 9003, opts),
    ]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(f.lrclibCalls()).toHaveLength(3);
    expect(f.maxLrclibInflight()).toBe(1);
  });
  it("A1 a failed LRCLIB call does not block the ones queued behind it", async () => {
    let n = 0;
    const f = fakeFetch({
      lrclibDelayMs: 10,
      lrclib: () => (++n === 1 ? reply("boom", 500) : lrclibWith({})()),
    });
    const opts = { fetch: f.fetch, timeoutMs: 1000 };
    const [first, second] = await Promise.all([
      fetchSongSource(VIDEO, 9001, opts),
      fetchSongSource(VIDEO, 9002, opts),
    ]);
    expect(first).toEqual({ ok: false, reason: "lyricsUnavailable" });
    expect(second.ok).toBe(true);
    expect(f.maxLrclibInflight()).toBe(1);
  });
  it.each([429, 503])(
    "A2 on %i with Retry-After it gives up as lyricsUnavailable and does not retry",
    async (status) => {
      const f = fakeFetch({ lrclib: () => reply("slow down", status, { "retry-after": "120" }) });
      const result = await fetchSongSource(VIDEO, LRCLIB_ID, { fetch: f.fetch, timeoutMs: 1000 });
      expect(result).toEqual({ ok: false, reason: "lyricsUnavailable" });
      expect(f.lrclibCalls()).toHaveLength(1);
    },
  );
});

describe("S-034 licensing A2: the Retry-After deadline is kept", () => {
  const second = 1000;
  const opts = (f: ReturnType<typeof fakeFetch>, random = 0.5) => ({
    fetch: f.fetch,
    timeoutMs: 1000,
    random: () => random,
  });
  const down = (status: number, headers?: Record<string, string>) =>
    fakeFetch({ lrclib: () => reply("slow down", status, headers) });

  it("A2 a second request inside the Retry-After window makes zero LRCLIB calls", async () => {
    const f = down(429, { "retry-after": "120" });
    await fetchSongSource(VIDEO, LRCLIB_ID, opts(f));
    expect(f.lrclibCalls()).toHaveLength(1);

    vi.setSystemTime(new Date(GOLDEN_FETCHED_AT.getTime() + 60 * second));
    const again = await fetchSongSource(VIDEO, 9002, opts(f));
    expect(again).toEqual({ ok: false, reason: "lyricsUnavailable" });
    expect(f.lrclibCalls()).toHaveLength(1);
  });
  it("A2 adds up to 30% jitter: 120 s + 0.5 * 30% = 138 s", async () => {
    const f = down(429, { "retry-after": "120" });
    await fetchSongSource(VIDEO, LRCLIB_ID, opts(f));
    const ok = fakeFetch();

    vi.setSystemTime(new Date(GOLDEN_FETCHED_AT.getTime() + 137 * second));
    await fetchSongSource(VIDEO, LRCLIB_ID, opts(ok));
    expect(ok.lrclibCalls()).toHaveLength(0);

    vi.setSystemTime(new Date(GOLDEN_FETCHED_AT.getTime() + 139 * second));
    const result = await fetchSongSource(VIDEO, LRCLIB_ID, opts(ok));
    expect(result.ok).toBe(true);
    expect(ok.lrclibCalls()).toHaveLength(1);
  });
  it("A2 a 503 without Retry-After waits a short default of 60 s", async () => {
    const f = down(503);
    await fetchSongSource(VIDEO, LRCLIB_ID, opts(f, 0));
    const ok = fakeFetch();

    vi.setSystemTime(new Date(GOLDEN_FETCHED_AT.getTime() + 59 * second));
    await fetchSongSource(VIDEO, LRCLIB_ID, opts(ok, 0));
    expect(ok.lrclibCalls()).toHaveLength(0);

    vi.setSystemTime(new Date(GOLDEN_FETCHED_AT.getTime() + 61 * second));
    expect((await fetchSongSource(VIDEO, LRCLIB_ID, opts(ok, 0))).ok).toBe(true);
  });
  it("A2 reads a Retry-After given as an HTTP date", async () => {
    const at = new Date(GOLDEN_FETCHED_AT.getTime() + 90 * second).toUTCString();
    const f = down(429, { "retry-after": at });
    await fetchSongSource(VIDEO, LRCLIB_ID, opts(f, 0));
    const ok = fakeFetch();

    vi.setSystemTime(new Date(GOLDEN_FETCHED_AT.getTime() + 80 * second));
    await fetchSongSource(VIDEO, LRCLIB_ID, opts(ok, 0));
    expect(ok.lrclibCalls()).toHaveLength(0);

    vi.setSystemTime(new Date(GOLDEN_FETCHED_AT.getTime() + 91 * second));
    expect((await fetchSongSource(VIDEO, LRCLIB_ID, opts(ok, 0))).ok).toBe(true);
  });
  it.each([500, 404])("A2 other failures (%s) set no deadline", async (code) => {
    const f = fakeFetch({ lrclib: () => reply("boom", code) });
    await fetchSongSource(VIDEO, LRCLIB_ID, opts(f));
    const ok = fakeFetch();
    expect((await fetchSongSource(VIDEO, LRCLIB_ID, opts(ok))).ok).toBe(true);
  });
});
