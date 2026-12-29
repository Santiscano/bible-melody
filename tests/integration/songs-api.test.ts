import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/songs/[id]/route";
import { POST } from "@/app/api/songs/route";
import { getDb } from "@/server/db/client";
import { publishSong } from "@/server/repositories/songs";
import { runIngestion } from "@/server/services/songs/ingestion";
import { resetLrclibBackoffForTests } from "@/server/services/songs/sources";
import { song } from "../helpers/fixtures";
import { setupTestDb } from "../helpers/db";
import {
  LRCLIB_ID,
  LYRICS,
  SPANISH,
  TOKEN,
  VIDEO,
  VIDEO_2,
  WRONG_TOKEN,
  addBody,
  captureLogs,
  drain,
  fakeFetch,
  getRequest,
  idContext,
  lrclibFixture,
  lrclibWith,
  oembedFixture,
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
async function add(body: unknown = addBody(), token: string | null = TOKEN) {
  const res = await POST(postRequest(body, token));
  return { res, body: (await res.json()) as Record<string, unknown> };
}
async function status(id = VIDEO, token: string | null = TOKEN) {
  const res = await GET(getRequest(id, token), idContext(id));
  return { res, body: (await res.json()) as Record<string, unknown> };
}

describe("S-034 AC1 ingest a song", () => {
  it("AC1 answers 202 with songId and status, then ends as pendingTranslation with the source", async () => {
    network();
    const { res, body } = await add();
    expect(res.status).toBe(202);
    expect(body).toEqual({ songId: VIDEO, status: "ingested" });
    expect((await status()).body).toMatchObject({ songId: VIDEO, status: "ingested" });

    await drain();
    const answer = await status();
    expect(answer.res.status).toBe(200);
    expect(answer.body).toMatchObject({ songId: VIDEO, status: "pendingTranslation" });
    expect(answer.body.lineCount).toBe(10);

    const saved = (await record())!;
    expect(saved.status).toBe("pendingTranslation");
    const source = saved.source as Record<string, unknown> & { lines: Record<string, unknown>[] };
    expect(source.videoTitle).toBe(oembedFixture.title);
    expect(source.videoUrl).toBe(`https://www.youtube.com/watch?v=${VIDEO}`);
    expect(source.fetchedAt).toBeInstanceOf(Date);
    expect(source.lrclib).toMatchObject({
      id: LRCLIB_ID,
      url: `https://lrclib.net/api/get/${LRCLIB_ID}`,
      trackName: lrclibFixture.trackName,
      artistName: lrclibFixture.artistName,
    });
    expect(source.lines[0]).toEqual({
      idx: 0,
      startMs: 5000,
      endMs: 9500,
      textEn: "Lantern on the quiet shore",
    });
    expect(source.lines.every((l) => (l.endMs as number) > (l.startMs as number))).toBe(true);
  });
  it("AC1 no Spanish line exists yet and the song is not in songs", async () => {
    network();
    await add();
    await drain();
    expect(JSON.stringify(await record())).not.toContain("textEs");
    expect(await (await getDb()).collection("songs").countDocuments()).toBe(0);
  });
  it("AC1 asks YouTube first, then makes one LRCLIB call, one request at a time", async () => {
    const f = network();
    await add();
    await drain();
    expect(f.oembedCalls()).toHaveLength(1);
    expect(f.lrclibCalls().map((c) => c.url)).toEqual([`https://lrclib.net/api/get/${LRCLIB_ID}`]);
  });
});

describe("S-034 AC2 optional fields", () => {
  it("AC2 keeps title, artist and offsetMs of 1500 instead of the LRCLIB ones", async () => {
    network();
    await add(addBody({ title: "My Title", artist: "My Artist", offsetMs: 1500 }));
    await drain();
    expect(await record()).toMatchObject({
      status: "pendingTranslation",
      title: "My Title",
      artist: "My Artist",
      offsetMs: 1500,
    });
  });
  it("AC2 without overrides the LRCLIB title and artist are used, with offset 0", async () => {
    network();
    await add();
    await drain();
    expect(await record()).toMatchObject({
      title: lrclibFixture.trackName,
      artist: lrclibFixture.artistName,
      offsetMs: 0,
    });
  });
  it("S-047 AC3 keeps an offset of -20 s", async () => {
    network();
    const { res } = await add(addBody({ offsetMs: -20_000 }));
    expect(res.status).toBe(202);
    expect(await record()).toMatchObject({ offsetMs: -20_000 });
  });
  it.each([1.5, 1e20])("S-047 AC4 refuses offsetMs %d with 422 and stores nothing", async (off) => {
    const f = network();
    const { res, body } = await add(addBody({ offsetMs: off }));
    expect(res.status).toBe(422);
    expect(body).toEqual({ error: "invalidInput", fields: ["offsetMs"] });
    expect(await stored()).toBe(0);
    expect(f.calls).toHaveLength(0);
    expect(queuedJobs()).toBe(0);
  });
});

describe("S-034 AC3 status lookup", () => {
  it("AC3 an unknown or malformed id with a valid token is 404 notFound", async () => {
    network();
    for (const id of [VIDEO_2, "not-an-id", "x".repeat(40)]) {
      const { res, body } = await status(id);
      expect(res.status).toBe(404);
      expect(body).toEqual({ error: "notFound" });
    }
  });
  it("AC3 a published song answers published with its line count", async () => {
    network();
    await publishSong({ ...song, _id: VIDEO, youtubeVideoId: VIDEO });
    const { res, body } = await status();
    expect(res.status).toBe(200);
    expect(body).toEqual({ songId: VIDEO, status: "published", lineCount: song.lines.length });
  });
  it("AC3 a failed song carries a reason code and no lyric text", async () => {
    network({ lrclib: () => reply({ code: 404 }, 404) });
    await add();
    await drain();
    const { res, body } = await status();
    expect(res.status).toBe(200);
    expect(body).toEqual({ songId: VIDEO, status: "failed", reason: "lyricsNotFound" });
    for (const line of LYRICS) expect(JSON.stringify(body)).not.toContain(line);
  });
});

describe("S-034 AC4 token required", () => {
  const bad: [string, string | null][] = [
    ["missing", null],
    ["wrong", WRONG_TOKEN],
  ];
  it.each(bad)(
    "AC4 a %s token gets 401 on the add-song request and stores nothing",
    async (_n, token) => {
      const f = network();
      const { res, body } = await add(addBody(), token);
      expect(res.status).toBe(401);
      expect(body).toEqual({ error: "unauthorized" });
      expect(await stored()).toBe(0);
      expect(f.calls).toHaveLength(0);
      expect(queuedJobs()).toBe(0);
    },
  );
  it.each(bad)(
    "AC4 a %s token gets the same 401 for an existing and an unknown id",
    async (_n, token) => {
      network();
      await add();
      await drain();
      const existing = await status(VIDEO, token);
      const unknown = await status(VIDEO_2, token);
      expect(existing.res.status).toBe(401);
      expect(unknown.res.status).toBe(401);
      expect(existing.body).toEqual(unknown.body);
      expect(existing.body).toEqual({ error: "unauthorized" });
    },
  );
  it("AC4 checks the token before reading the body (an invalid body is still 401)", async () => {
    const res = await POST(postRequest("{not json", WRONG_TOKEN, true));
    expect(res.status).toBe(401);
  });
  it.each([
    ["unset", undefined],
    ["empty", ""],
    ["shorter than 32 characters", "short-token"],
  ])("AC4 fails closed when the server token is %s", async (_n, value) => {
    const f = network();
    if (value === undefined) delete process.env.SONGS_API_TOKEN;
    else process.env.SONGS_API_TOKEN = value;
    const post = await POST(postRequest(addBody(), value || TOKEN));
    const get = await GET(getRequest(VIDEO, value || TOKEN), idContext(VIDEO));
    expect(post.status).toBe(401);
    expect(get.status).toBe(401);
    expect(await stored()).toBe(0);
    expect(f.calls).toHaveLength(0);
  });
});

describe("S-034 AC5 invalid input", () => {
  const url = (rest: string) => `https://www.youtube.com/${rest}`;
  it.each([
    ["another host", { youtubeUrl: "https://vimeo.com/watch?v=abcDEF12_-x" }, "youtubeUrl"],
    ["a playlist", { youtubeUrl: url("playlist?list=PLabcDEF12_-xyz") }, "youtubeUrl"],
    ["text", { youtubeUrl: "my favorite song" }, "youtubeUrl"],
    ["a non-numeric LRCLIB id", { lrclibId: "abc" }, "lrclibId"],
    ["a missing link", { youtubeUrl: undefined }, "youtubeUrl"],
  ])(
    "AC5 %s is 422 naming the field, nothing stored, no outbound request",
    async (_n, patch, field) => {
      const f = network();
      const { res, body } = await add({ ...addBody(), ...patch });
      expect(res.status).toBe(422);
      expect(body).toEqual({ error: "invalidInput", fields: [field] });
      expect(await stored()).toBe(0);
      expect(f.calls).toHaveLength(0);
      expect(queuedJobs()).toBe(0);
    },
  );
  it("AC5 a body that is not JSON is 422 on the body field", async () => {
    const f = network();
    const res = await POST(postRequest("{not json", TOKEN, true));
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "invalidInput", fields: ["body"] });
    expect(f.calls).toHaveLength(0);
  });
  it("AC5 the 422 answer never repeats the values it was sent", async () => {
    network();
    const { body } = await add(addBody({ youtubeUrl: "https://evil.example/secret-thing" }));
    expect(JSON.stringify(body)).not.toContain("secret-thing");
  });
  it("AC5 accepts the LRCLIB id as a numeric string", async () => {
    network();
    const { res } = await add(addBody({ lrclibId: String(LRCLIB_ID) }));
    expect(res.status).toBe(202);
  });
});

describe("S-034 AC6 no duplicates", () => {
  it("AC6 a second request answers 200 with the existing id and status and overwrites nothing", async () => {
    const f = network();
    await add(addBody({ title: "First Title", offsetMs: 1500 }));
    await drain();
    const before = await record();
    const { res, body } = await add(addBody({ title: "Other Title", offsetMs: -500 }));
    expect(res.status).toBe(200);
    expect(body).toEqual({ songId: VIDEO, status: "pendingTranslation" });
    await drain();
    expect(await stored()).toBe(1);
    expect(await record()).toEqual(before);
    expect(f.lrclibCalls()).toHaveLength(1);
  });
  it("AC6 two requests at the same moment make one song and one pair of outbound calls", async () => {
    const f = network();
    const [a, b] = await Promise.all([add(), add()]);
    expect([a.res.status, b.res.status].sort()).toEqual([200, 202]);
    expect(a.body.songId).toBe(VIDEO);
    expect(b.body.songId).toBe(VIDEO);
    await drain();
    expect(await stored()).toBe(1);
    expect(f.oembedCalls()).toHaveLength(1);
    expect(f.lrclibCalls()).toHaveLength(1);
    expect((await status()).body.status).toBe("pendingTranslation");
  });
  it("AC6 a song that is already published answers 200 published and writes nothing", async () => {
    const f = network();
    await publishSong({ ...song, _id: VIDEO, youtubeVideoId: VIDEO });
    const { res, body } = await add();
    expect(res.status).toBe(200);
    expect(body).toEqual({ songId: VIDEO, status: "published" });
    expect(await stored()).toBe(0);
    expect(f.calls).toHaveLength(0);
  });
  it("AC6 a song still ingesting is not started again", async () => {
    network();
    await add();
    const again = await add();
    expect(again.res.status).toBe(200);
    expect(again.body).toEqual({ songId: VIDEO, status: "ingested" });
    expect(queuedJobs()).toBe(1);
  });
});

describe("S-034 AC7 lyrics not found or LRCLIB down", () => {
  it.each([
    ["LRCLIB 404", "lyricsNotFound", { lrclib: () => reply({ code: 404 }, 404) }],
    ["no synced lyrics", "lyricsNotFound", { lrclib: lrclibWith({ syncedLyrics: null }) }],
    ["LRCLIB 500", "lyricsUnavailable", { lrclib: () => reply("boom", 500) }],
    [
      "LRCLIB 429",
      "lyricsUnavailable",
      { lrclib: () => reply("slow", 429, { "retry-after": "60" }) },
    ],
    [
      "a network error",
      "lyricsUnavailable",
      {
        lrclib: () => {
          throw new TypeError("fetch failed");
        },
      },
    ],
    [
      "a timeout",
      "lyricsUnavailable",
      { lrclib: () => Promise.reject(new DOMException("timed out", "TimeoutError")) },
    ],
  ])("AC7 %s ends failed/%s with nothing partial", async (_n, reason, over) => {
    const f = network(over);
    await add();
    await drain();
    expect((await status()).body).toEqual({ songId: VIDEO, status: "failed", reason });
    const saved = (await record())!;
    expect(saved.source).toBeUndefined();
    expect(saved.lineCount).toBeUndefined();
    expect(await (await getDb()).collection("songs").countDocuments()).toBe(0);
    expect(f.lrclibCalls()).toHaveLength(1); // no retry loop (A2)
  });
  it("AC7 sending the request again after a failure starts a new attempt and can succeed", async () => {
    network({ lrclib: () => reply("boom", 500) });
    await add();
    await drain();
    expect((await record())!.attempt).toBe(1);

    network();
    const { res, body } = await add();
    expect(res.status).toBe(202);
    expect(body).toEqual({ songId: VIDEO, status: "ingested" });
    await drain();
    expect(await record()).toMatchObject({ status: "pendingTranslation", attempt: 2 });
    expect((await record())!.reason).toBeUndefined();
    expect(await stored()).toBe(1);
  });
  it("AC7 an attempt that never finished (over 5 minutes) reads as failed/interrupted and can be retried", async () => {
    network();
    await add(); // the work is queued but never runs: a lost after()
    const old = new Date(Date.now() - 6 * 60_000);
    await (await ingestions()).updateOne({ _id: VIDEO as never }, { $set: { updatedAt: old } });
    expect((await status()).body).toEqual({
      songId: VIDEO,
      status: "failed",
      reason: "interrupted",
    });
    const retry = await add();
    expect(retry.res.status).toBe(202);
    await drain(); // runs the lost attempt-1 job and the new attempt-2 job
    expect(await record()).toMatchObject({ status: "pendingTranslation", attempt: 2 });
  });
  it("AC7 an ingestion that is only 4 minutes old is still ingested, not interrupted", async () => {
    network();
    await add();
    const recent = new Date(Date.now() - 4 * 60_000);
    await (await ingestions()).updateOne({ _id: VIDEO as never }, { $set: { updatedAt: recent } });
    expect((await status()).body).toMatchObject({ status: "ingested" });
  });
  it("AC7 a stale worker cannot overwrite a newer attempt", async () => {
    network();
    await add();
    await (await ingestions()).updateOne({ _id: VIDEO as never }, { $set: { attempt: 2 } });
    await runIngestion(VIDEO, 1); // attempt 1 finishes late
    expect(await record()).toMatchObject({ status: "ingested", attempt: 2 });
    expect((await record())!.source).toBeUndefined();
  });
  it("AC7 LRCLIB calls from different songs never overlap (A1)", async () => {
    const f = network({ lrclibDelayMs: 25 });
    await add(addBody({ lrclibId: 9001 }));
    await add({ youtubeUrl: `https://youtu.be/${VIDEO_2}`, lrclibId: 9002 });
    await drain();
    expect(f.lrclibCalls()).toHaveLength(2);
    expect(f.maxLrclibInflight()).toBe(1);
    expect((await record(VIDEO_2))!.status).toBe("pendingTranslation");
  });
});

describe("S-034 AC8 video unavailable", () => {
  it.each([401, 403, 404])("AC8 oEmbed %i ends failed/videoUnavailable, hidden", async (code) => {
    const f = network({ oembed: () => reply("nope", code) });
    await add();
    await drain();
    expect((await status()).body).toEqual({
      songId: VIDEO,
      status: "failed",
      reason: "videoUnavailable",
    });
    expect(f.lrclibCalls()).toHaveLength(0);
    expect(await (await getDb()).collection("songs").countDocuments()).toBe(0);
  });
  it("AC8 an oEmbed call that never answers is videoUnavailable", async () => {
    network({ oembed: () => Promise.reject(new DOMException("timed out", "TimeoutError")) });
    await add();
    await drain();
    expect((await status()).body).toMatchObject({ status: "failed", reason: "videoUnavailable" });
  });
});

describe("S-034 AC12 private data stays private", () => {
  const secrets = [...LYRICS, ...SPANISH.values(), TOKEN, WRONG_TOKEN];
  it("AC12 no response or log in any scenario contains lyrics, Spanish lines or the token", async () => {
    const bodies: string[] = [];
    const logs = await captureLogs(async () => {
      const keep = async (p: Promise<{ res: Response; body: unknown }>) =>
        bodies.push(JSON.stringify((await p).body));

      network();
      await keep(add());
      await drain();
      await keep(status());
      await keep(add());
      await keep(add(addBody(), WRONG_TOKEN));
      await keep(status(VIDEO, null));
      await keep(add(addBody({ offsetMs: 99_999 })));
      await keep(add({ youtubeUrl: "https://evil.example", lrclibId: "x" }));
      const bad = await POST(postRequest("{broken", TOKEN, true));
      bodies.push(await bad.text());

      network({ lrclib: () => reply({ syncedLyrics: LYRICS.join("\n"), id: "bad shape" }) });
      await keep(add({ youtubeUrl: `https://youtu.be/${VIDEO_2}`, lrclibId: 5 }));
      await drain();
      await keep(status(VIDEO_2));

      network({ oembed: () => reply("private video", 403) });
      await (await ingestions()).deleteMany({});
      await keep(add());
      await drain();
      await keep(status());

      delete process.env.SONGS_API_TOKEN;
      await keep(add());
    });
    const everything = [...bodies, logs].join("\n");
    for (const secret of secrets) expect(everything).not.toContain(secret);
  });
});
