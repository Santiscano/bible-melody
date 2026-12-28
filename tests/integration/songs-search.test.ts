// S-036: add a song by title and artist. Lyrics are INVENTED; no network.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/songs/[id]/route";
import { POST } from "@/app/api/songs/route";
import { getDb } from "@/server/db/client";
import { resetLrclibBackoffForTests } from "@/server/services/songs/sources";
import { setupTestDb } from "../helpers/db";
import {
  LRCLIB_ID,
  LYRICS,
  TOKEN,
  VIDEO,
  VIDEO_2,
  VIDEO_URL,
  captureLogs,
  drain,
  fakeFetch,
  getRequest,
  idContext,
  lrclibFixture,
  postRequest,
  queuedJobs,
  reply,
} from "../helpers/songs-api";

// Next's after() only works inside a request: the stand-in queues the work until `drain()`.
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (await import("../helpers/songs-api")).after,
}));

setupTestDb();

let saved: string | undefined;
beforeEach(() => {
  resetLrclibBackoffForTests(); // the 429 case below must not block the next tests
  saved = process.env.SONGS_API_TOKEN;
  process.env.SONGS_API_TOKEN = TOKEN;
});
afterEach(async () => {
  await drain();
  vi.unstubAllGlobals();
  if (saved === undefined) delete process.env.SONGS_API_TOKEN;
  else process.env.SONGS_API_TOKEN = saved;
});

const ingestions = async () => (await getDb()).collection("song_ingestions");
const record = async (id = VIDEO) => (await ingestions()).findOne({ _id: id as never });
const stored = async () => (await ingestions()).countDocuments();

/** Installs the fake fetch as the global `fetch` the services use. */
function network(over: Parameters<typeof fakeFetch>[0] = {}) {
  const f = fakeFetch(over);
  vi.stubGlobal("fetch", f.fetch);
  return f;
}
async function add(body: unknown, token: string | null = TOKEN) {
  const res = await POST(postRequest(body, token));
  return { res, body: (await res.json()) as Record<string, unknown> };
}
async function status(id = VIDEO, token: string | null = TOKEN) {
  const res = await GET(getRequest(id, token), idContext(id));
  return { res, body: (await res.json()) as Record<string, unknown> };
}

const SEARCH = { youtubeUrl: VIDEO_URL, title: "Invented Shore Song", artist: "Invented Artist" };
const SECOND = { ...SEARCH, youtubeUrl: `https://www.youtube.com/watch?v=${VIDEO_2}` };
const found = (...entries: Partial<typeof lrclibFixture>[]) => ({
  lrclib: () => reply(entries.map((e) => ({ ...lrclibFixture, ...e }))),
});

describe("S-036 add a song by title and artist", () => {
  it("AC1 AC8 one clear match: pendingTranslation, chosen id recorded, one call in all", async () => {
    const f = network(found({ id: 77 }, { id: 78, syncedLyrics: null }));
    const { res, body } = await add(SEARCH);
    expect(res.status).toBe(202);
    expect(body).toEqual({ songId: VIDEO, status: "ingested" });
    await drain();
    expect((await status()).body).toMatchObject({ status: "pendingTranslation", lineCount: 10 });
    expect((await record())?.source.lrclib).toMatchObject({
      id: 77,
      url: "https://lrclib.net/api/get/77",
      foundBy: "search",
    });
    expect(f.lrclibCalls()).toHaveLength(1);
    const url = new URL(f.lrclibCalls()[0].url);
    expect(url.pathname).toBe("/api/search");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      track_name: SEARCH.title,
      artist_name: SEARCH.artist,
    });
    expect(f.lrclibCalls()[0].headers["user-agent"]).toContain("bible-melody/");
  });
  it("AC3 an ambiguous search fails with candidate ids and no text; an explicit id then works", async () => {
    network(found({ id: 77 }, { id: 78, syncedLyrics: "[00:05.00]Rest beside the open sea" }));
    const logs = await captureLogs(async () => {
      await add(SEARCH);
      await drain();
    });
    const { body } = await status();
    expect(body).toEqual({
      songId: VIDEO,
      status: "failed",
      reason: "lyricsAmbiguous",
      candidateIds: [77, 78],
    });
    const everything = logs + JSON.stringify([body, await record()]);
    for (const line of LYRICS) expect(everything).not.toContain(line);

    network();
    expect((await add({ ...SEARCH, lrclibId: 77 })).res.status).toBe(202);
    await drain();
    const later = (await status()).body;
    expect(later.status).toBe("pendingTranslation");
    expect(later).not.toHaveProperty("candidateIds");
  });
  it("AC2 an incomplete record among the results does not spoil the search", async () => {
    network(found({ id: 77 }, { id: 78, duration: null as never, syncedLyrics: null }));
    await add(SEARCH);
    await drain();
    expect((await status()).body).toMatchObject({ status: "pendingTranslation" });
    expect((await record())?.source.lrclib.id).toBe(77);
  });
  it("AC4 only unreadable records is a failure of the service, not a missing lyric", async () => {
    network(found({ id: 78, duration: null as never }));
    await add(SEARCH);
    await drain();
    expect((await status()).body).toMatchObject({ status: "failed", reason: "lyricsUnavailable" });
  });
  it.each([
    ["no candidates", found()],
    ["none synced", found({ id: 77, syncedLyrics: null })],
  ])("AC4 %s ends failed / lyricsNotFound", async (_n, over) => {
    network(over);
    await add(SEARCH);
    await drain();
    expect((await status()).body).toMatchObject({ status: "failed", reason: "lyricsNotFound" });
  });
  it("AC5 an explicit id makes no search, even with title and artist", async () => {
    const f = network();
    await add({ ...SEARCH, lrclibId: LRCLIB_ID });
    await drain();
    expect(f.lrclibCalls().map((c) => c.url)).toEqual([`https://lrclib.net/api/get/${LRCLIB_ID}`]);
    expect((await record())?.source.lrclib).not.toHaveProperty("foundBy");
  });
  it.each([
    [{ title: "T" }, ["lrclibId", "artist"]],
    [{ artist: "A" }, ["lrclibId", "title"]],
    [{}, ["lrclibId", "title", "artist"]],
  ])("AC6 %j is 422 naming what is missing; nothing stored or sent", async (extra, fields) => {
    const f = network();
    const { res, body } = await add({ youtubeUrl: VIDEO_URL, ...extra });
    expect(res.status).toBe(422);
    expect(body).toEqual({ error: "invalidInput", fields });
    expect(await stored()).toBe(0);
    expect(queuedJobs()).toBe(0);
    expect(f.calls).toEqual([]);
  });
  it("AC7 a 429 on a search sets the shared wait: the next request makes no LRCLIB call", async () => {
    const f = network({ lrclib: () => reply("slow down", 429, { "retry-after": "60" }) });
    await add(SEARCH);
    await drain();
    expect((await status()).body).toMatchObject({ status: "failed", reason: "lyricsUnavailable" });
    await add(SECOND);
    await drain();
    expect((await status(VIDEO_2)).body).toMatchObject({ reason: "lyricsUnavailable" });
    expect(f.lrclibCalls()).toHaveLength(1);
  });
  it("AC7 a search and a get by id never run at the same time", async () => {
    const f = network({
      lrclibDelayMs: 20,
      lrclib: (url) => reply(url.includes("search") ? [lrclibFixture] : lrclibFixture),
    });
    await add(SEARCH);
    await add({ ...SECOND, lrclibId: LRCLIB_ID });
    await drain();
    expect(f.lrclibCalls()).toHaveLength(2);
    expect(f.maxLrclibInflight()).toBe(1);
  });
  it("AC9 a song that already exists is answered as is, with one search in all", async () => {
    const f = network(found({ id: 77 }));
    const both = await Promise.all([add(SEARCH), add(SEARCH)]);
    expect(both.map((r) => r.res.status).sort()).toEqual([200, 202]);
    await drain();
    expect((await add(SEARCH)).body).toEqual({ songId: VIDEO, status: "pendingTranslation" });
    await drain();
    expect(await stored()).toBe(1);
    expect(f.lrclibCalls()).toHaveLength(1);
  });
});
