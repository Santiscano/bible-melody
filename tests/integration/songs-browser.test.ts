// S-038 T1: adding a song from the browser (Server Actions over the same services as the API).
// INVENTED lyrics only, fake fetch for YouTube / LRCLIB / Gemini, in-memory MongoDB. Nothing here
// can reach the network, and the API token is never set on the browser path.
import { Collection } from "mongodb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/songs/route";
import { addSongAction } from "@/app/(app)/songs/new/actions";
import { retrySongAction, retryTranslationAction } from "@/app/(app)/songs/new/[id]/actions";
import { getDb } from "@/server/db/client";
import { publishSong } from "@/server/repositories/songs";
import { addSongFromForm, retrySong, retrySongTranslation } from "@/server/services/songs/browser";
import { getSongProgress } from "@/server/services/songs/progress";
import { resetLrclibBackoffForTests } from "@/server/services/songs/sources";
import { song as publishedFixture } from "../helpers/fixtures";
import { resetJar, signInAs } from "../helpers/auth";
import { setupTestDb } from "../helpers/db";
import {
  BODY_MARKER,
  DUMMY_KEY,
  GEMINI_HOST,
  NOW,
  deferred,
  geminiFake,
  geminiValid,
  loadGate,
  retryInfo429,
  unavailable503,
} from "../helpers/gemini-fake";
import {
  LRCLIB_ID,
  LYRICS,
  SPANISH,
  TOKEN,
  VIDEO,
  VIDEO_URL,
  addBody,
  captureLogs,
  drain,
  postRequest,
  queuedJobs,
  reply,
} from "../helpers/songs-api";

// Next's after() only works inside a request: the stand-in queues the work until `drain()`.
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (await import("../helpers/songs-api")).after,
}));
// S-018: the add-song access is the stored role of the signed-in user (cookie jar stand-in).
vi.mock("next/headers", async () => (await import("../helpers/auth")).nextHeadersMock);
// redirect() throws in Next; the stand-in throws an error that carries the target.
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { redirectTo: url });
  },
}));

setupTestDb();

const { after } = await import("../helpers/songs-api");
const schedule = (task: () => Promise<void>) => after(task);

let fake: ReturnType<typeof geminiFake>;
const allCalls = () => [...fake.base.calls, ...fake.geminiCalls];
function install(respond?: Parameters<typeof geminiFake>[0]) {
  fake = geminiFake(respond);
  vi.stubGlobal("fetch", fake.fetch);
}
/** The automatic translator on, as the owner configures it. */
function translatorOn() {
  vi.stubEnv("GEMINI_API_KEY", DUMMY_KEY);
  vi.stubEnv("GEMINI_LYRICS_OPT_IN", "yes");
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  resetLrclibBackoffForTests();
  // The owner's token is NOT needed on the browser path: it stays unset for every test but POST.
  vi.stubEnv("SONGS_API_TOKEN", undefined);
  // S-018 AC7: an admin is signed in; the S-038 behavior is unchanged for them.
  resetJar();
  await signInAs("admin");
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("GEMINI_LYRICS_OPT_IN", "no");
  vi.stubEnv("GEMINI_MODEL", undefined);
  vi.stubEnv("GEMINI_DAILY_CALL_CAP", undefined);
  await loadGate()
    .then((g) => g.resetTranslatorGateForTests({ gapMs: 0 }))
    .catch(() => {});
  install();
});
afterEach(async () => {
  await drain();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const ingestions = async () => (await getDb()).collection("song_ingestions");
const record = async (id = VIDEO) => (await ingestions()).findOne({ _id: id as never });
const stored = async () => (await ingestions()).countDocuments();
const songsCount = async () => (await getDb()).collection("songs").countDocuments();

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const goodForm = (extra: Record<string, string> = {}) =>
  form({ youtubeUrl: VIDEO_URL, lrclib: String(LRCLIB_ID), ...extra });
const add = (data = goodForm()) => addSongFromForm(data, { schedule });
const redirectOf = async (run: () => Promise<unknown>) => {
  try {
    await run();
  } catch (error) {
    return (error as { redirectTo?: string }).redirectTo;
  }
  return undefined;
};
const everyLyric = [...LYRICS, ...SPANISH.values()];
const noLeaks = (value: unknown) => {
  const text = JSON.stringify(value) ?? "";
  for (const secret of [
    TOKEN,
    DUMMY_KEY,
    "GEMINI",
    BODY_MARKER,
    "Invented",
    "(Official Video)",
    ...everyLyric,
  ])
    expect(text).not.toContain(secret);
};

describe("S-038 AC1 add a song", () => {
  it("AC1 creates the song once and ends pendingTranslation when the lyrics are in", async () => {
    expect(await add()).toEqual({ ok: true, songId: VIDEO, started: true });
    expect(await stored()).toBe(1);
    expect((await record())!.status).toBe("ingested");
    expect(allCalls()).toHaveLength(0); // nothing is fetched while the request is answered
    expect(queuedJobs()).toBe(1);

    await drain();
    expect(await stored()).toBe(1);
    expect(await record()).toMatchObject({ status: "pendingTranslation", lineCount: 10 });
    expect(fake.base.oembedCalls()).toHaveLength(1);
    expect(fake.base.lrclibCalls()).toHaveLength(1);
    expect(fake.base.lrclibCalls()[0].url).toBe(`https://lrclib.net/api/get/${LRCLIB_ID}`);
  });
  it("AC1 the record equals the one POST /api/songs creates for the same input", async () => {
    const strip = (r: Record<string, unknown> | null) => {
      const { startedAt, updatedAt, source, ...rest } = r as Record<string, unknown> & {
        source: { fetchedAt: unknown };
      };
      void startedAt;
      void updatedAt;
      return { ...rest, source: { ...source, fetchedAt: undefined } };
    };
    await add(goodForm({ title: "My Title", artist: "My Artist", offsetMs: "1500" }));
    await drain();
    const fromBrowser = strip(await record());

    await (await ingestions()).deleteMany({});
    vi.stubEnv("SONGS_API_TOKEN", TOKEN);
    const res = await POST(
      postRequest(addBody({ title: "My Title", artist: "My Artist", offsetMs: 1500 })),
    );
    expect(res.status).toBe(202);
    await drain();
    expect(strip(await record())).toEqual(fromBrowser);
  });
  it("AC1 the Server Action redirects to the progress page and the work still runs after it", async () => {
    expect(await redirectOf(() => addSongAction(null, goodForm()))).toBe(`/songs/new/${VIDEO}`);
    expect(await stored()).toBe(1);
    await drain();
    expect(await record()).toMatchObject({ status: "pendingTranslation" });
  });
  it("AC1 the token is not needed and not read on this path", async () => {
    expect(process.env.SONGS_API_TOKEN).toBeUndefined();
    expect(await add()).toMatchObject({ ok: true });
  });
});

describe("S-038 AC2 optional fields", () => {
  it("AC2 title, artist and offset are stored in the request and kept by the song", async () => {
    await add(goodForm({ title: "My Title", artist: "My Artist", offsetMs: "1500" }));
    await drain();
    expect(await record()).toMatchObject({
      request: { lrclibId: LRCLIB_ID, title: "My Title", artist: "My Artist", offsetMs: 1500 },
      title: "My Title",
      artist: "My Artist",
      offsetMs: 1500,
    });
  });
  it("AC2 empty optional fields are valid and stored as absent", async () => {
    expect(await add(goodForm({ title: "", artist: "  ", offsetMs: "" }))).toMatchObject({
      ok: true,
    });
    expect((await record())!.request).toEqual({ lrclibId: LRCLIB_ID });
    await drain();
    expect(await record()).toMatchObject({ title: "Invented Shore Song", offsetMs: 0 });
  });
  it("AC2 an LRCLIB link is reduced to its id before anything is fetched", async () => {
    await add(goodForm({ lrclib: `https://lrclib.net/api/get/${LRCLIB_ID}` }));
    await drain();
    expect((await record())!.request).toEqual({ lrclibId: LRCLIB_ID });
    expect(fake.base.lrclibCalls().map((c) => c.url)).toEqual([
      `https://lrclib.net/api/get/${LRCLIB_ID}`,
    ]);
  });
});

describe("S-038 AC3 progress until published", () => {
  it("AC3 fetching -> waiting without translator, with a codes-only view", async () => {
    await add();
    expect(await getSongProgress(VIDEO, NOW)).toEqual({ step: "fetching", songId: VIDEO });
    await drain();
    const waiting = await getSongProgress(VIDEO, NOW);
    expect(waiting).toEqual({ step: "waiting", songId: VIDEO, translatorConfigured: false });
    noLeaks(waiting);
  });
  it("AC3 fetching -> translating -> published, and the link points to the song page", async () => {
    translatorOn();
    const answer = deferred<Response>();
    install((call) => (call.n === 1 ? answer.promise : geminiValid(call.units)));
    await add();
    expect(await getSongProgress(VIDEO, NOW)).toEqual({ step: "fetching", songId: VIDEO });

    const running = drain();
    await vi.waitFor(() => expect(fake.geminiCalls).toHaveLength(1));
    const translating = await getSongProgress(VIDEO, NOW);
    expect(translating).toEqual({ step: "translating", songId: VIDEO });
    noLeaks(translating);

    answer.resolve(geminiValid(fake.geminiCalls[0].units));
    await running;
    expect(await getSongProgress(VIDEO, NOW)).toEqual({
      step: "published",
      songId: VIDEO,
      href: `/songs/${VIDEO}`,
    });
    expect(await songsCount()).toBe(1);
  });
  it("AC3 no title, artist, lyric or Spanish line is in any view before published", async () => {
    translatorOn();
    install(() => unavailable503());
    await add(goodForm({ title: "Owner Title", artist: "Owner Artist" }));
    for (const when of ["accepted", "ingested", "waiting"]) {
      if (when === "ingested") await drain();
      const view = await getSongProgress(VIDEO, NOW);
      noLeaks(view);
      expect(JSON.stringify(view)).not.toContain("Owner Title");
      expect(JSON.stringify(view)).not.toContain("Owner Artist");
    }
  });
  it("AC3 an unknown song id and an invalid id are notFound", async () => {
    expect(await getSongProgress("zzzZZZ99_-y", NOW)).toEqual({ step: "notFound" });
    expect(await getSongProgress("abc", NOW)).toEqual({ step: "notFound" });
    expect(await getSongProgress("../etc/passwd", NOW)).toEqual({ step: "notFound" });
  });
});

describe("S-038 AC4 validation", () => {
  const invalid: [string, Record<string, string>, string][] = [
    ["another host", { youtubeUrl: "https://example.com/watch?v=abcDEF12_-x" }, "youtubeUrl"],
    ["no video id", { youtubeUrl: "https://www.youtube.com/watch" }, "youtubeUrl"],
    ["no LRCLIB entry", { lrclib: "" }, "lrclibId"],
    ["LRCLIB id 0", { lrclib: "0" }, "lrclibId"],
    ["LRCLIB id -3", { lrclib: "-3" }, "lrclibId"],
    ["an LRCLIB link of another host", { lrclib: "https://evil.com/api/get/9001" }, "lrclibId"],
    ["an offset with decimals", { offsetMs: "1.5" }, "offsetMs"],
    ["an offset that is not a number", { offsetMs: "abc" }, "offsetMs"],
    ["a title over 200 characters", { title: "t".repeat(201) }, "title"],
  ];
  it.each(invalid)(
    "AC4 %s: field marked, values kept, nothing stored, nothing fetched",
    async (_name, over, field) => {
      const data = goodForm(over);
      expect(await add(data)).toEqual({
        ok: false,
        code: "invalidInput",
        fields: [field],
        values: expect.objectContaining(Object.fromEntries(Object.entries(over))),
      });
      expect(await stored()).toBe(0);
      expect(queuedJobs()).toBe(0);
      expect(allCalls()).toHaveLength(0);
    },
  );
  it("AC4 the values sent back are trimmed and capped at 500 characters", async () => {
    const result = await add(
      goodForm({
        youtubeUrl: "https://example.com/x",
        title: `  ${"t".repeat(700)}  `,
        artist: "  Me  ",
      }),
    );
    expect(result).toMatchObject({ ok: false, code: "invalidInput" });
    const values = (result as { values: Record<string, string> }).values;
    expect(values.artist).toBe("Me");
    expect(values.title).toBe("t".repeat(500));
  });
  it("AC4 the Server Action answers the same state and does not redirect", async () => {
    const data = goodForm({ youtubeUrl: "https://example.com/x" });
    let result: unknown;
    const target = await redirectOf(async () => {
      result = await addSongAction(null, data);
    });
    expect(target).toBeUndefined();
    expect(result).toMatchObject({ ok: false, code: "invalidInput", fields: ["youtubeUrl"] });
    expect(await stored()).toBe(0);
    expect(allCalls()).toHaveLength(0);
  });
  it("AC4 a failure of the server is a generic code, never the error", async () => {
    const boom = new Error(`boom ${BODY_MARKER} mongodb://secret`);
    const spy = vi.spyOn(Collection.prototype, "insertOne").mockRejectedValue(boom);
    let result: unknown;
    const logs = await captureLogs(async () => {
      result = await add();
    });
    spy.mockRestore();
    expect(result).toMatchObject({ ok: false, code: "serverError" });
    noLeaks(result);
    expect(JSON.stringify(result)).not.toContain("mongodb://");
    expect(logs).not.toContain(BODY_MARKER);
    expect(logs).not.toContain("mongodb://");
  });
});

describe("S-038 AC5 failure and retry", () => {
  async function failed(over: { oembed404?: boolean; lrclib?: () => Response } = {}) {
    const base = geminiFake();
    fake = base;
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (over.oembed404 && url.startsWith("https://www.youtube.com/oembed"))
        return reply({ error: "not found" }, 404);
      if (over.lrclib && url.startsWith("https://lrclib.net/")) return over.lrclib();
      return base.fetch(input, init);
    });
  }

  it("AC5 a video that is not available ends failed / videoUnavailable, retryable", async () => {
    await failed({ oembed404: true });
    await add(goodForm({ title: "Keep Me", offsetMs: "500" }));
    await drain();
    const progress = await getSongProgress(VIDEO, NOW);
    expect(progress).toEqual({
      step: "failed",
      songId: VIDEO,
      reason: "videoUnavailable",
      canRetry: true,
    });
    noLeaks(progress);
  });
  it("AC5 lyrics that LRCLIB does not have end failed / lyricsNotFound, not retryable as is", async () => {
    await failed({ lrclib: () => reply({ statusCode: 404 }, 404) });
    await add();
    await drain();
    expect(await getSongProgress(VIDEO, NOW)).toEqual({
      step: "failed",
      songId: VIDEO,
      reason: "lyricsNotFound",
      canRetry: false,
    });
  });
  it("AC5 an LRCLIB error never reaches the view, the result or the logs", async () => {
    await failed({ lrclib: () => reply({ message: `${BODY_MARKER} raw provider text` }, 500) });
    let view: unknown;
    const logs = await captureLogs(async () => {
      await add();
      await drain();
      view = await getSongProgress(VIDEO, NOW);
    });
    expect(view).toEqual({
      step: "failed",
      songId: VIDEO,
      reason: "lyricsUnavailable",
      canRetry: true,
    });
    noLeaks(view);
    expect(logs).not.toContain(BODY_MARKER);
    expect(logs).not.toContain("raw provider text");
  });
  it("AC5 retrySong restarts a failed song with the stored request and goes back to fetching", async () => {
    await failed({ oembed404: true });
    await add(goodForm({ title: "Keep Me", artist: "Keep Artist", offsetMs: "500" }));
    await drain();
    const before = await record();
    install(); // the video is back
    expect(await retrySong(VIDEO, { schedule })).toEqual({
      ok: true,
      progress: { step: "fetching", songId: VIDEO },
    });
    await drain();
    const after = await record();
    expect(after).toMatchObject({
      status: "pendingTranslation",
      attempt: 2,
      title: "Keep Me",
      artist: "Keep Artist",
      offsetMs: 500,
    });
    expect(after!.request).toEqual(before!.request);
    expect(await stored()).toBe(1);
    expect(fake.base.lrclibCalls().map((c) => c.url)).toEqual([
      `https://lrclib.net/api/get/${LRCLIB_ID}`,
    ]);
  });
  it("AC5 retrySong also restarts an interrupted song (an `ingested` record that lost its job)", async () => {
    await add();
    await (
      await ingestions()
    ).updateOne(
      { _id: VIDEO as never },
      { $set: { updatedAt: new Date(NOW.getTime() - 10 * 60_000) } },
    );
    expect(await getSongProgress(VIDEO, NOW)).toEqual({
      step: "failed",
      songId: VIDEO,
      reason: "interrupted",
      canRetry: true,
    });
    expect(await retrySong(VIDEO, { schedule })).toMatchObject({
      ok: true,
      progress: { step: "fetching" },
    });
    await drain();
    expect(await record()).toMatchObject({ status: "pendingTranslation", attempt: 2 });
  });
  it("AC5 retrySong refuses what is not failed or does not exist", async () => {
    expect(await retrySong("zzzZZZ99_-y", { schedule })).toEqual({ ok: false, code: "notFound" });
    expect(await retrySong("abc", { schedule })).toEqual({ ok: false, code: "notFound" });
    await add();
    await drain(); // pendingTranslation
    const calls = allCalls().length;
    expect(await retrySong(VIDEO, { schedule })).toEqual({ ok: false, code: "notAllowed" });
    await publishSong(publishedFixture);
    expect(await retrySong(publishedFixture._id, { schedule })).toEqual({
      ok: false,
      code: "notAllowed",
    });
    expect(queuedJobs()).toBe(0);
    expect(allCalls()).toHaveLength(calls);
  });
  it("AC5 retrySong refuses a failed song the page marks not retryable, with no LRCLIB call", async () => {
    await failed({ lrclib: () => reply({ statusCode: 404 }, 404) });
    await add();
    await drain();
    expect(await getSongProgress(VIDEO, NOW)).toMatchObject({ canRetry: false });
    const calls = allCalls().length;
    expect(await retrySong(VIDEO, { schedule })).toEqual({ ok: false, code: "notAllowed" });
    expect(queuedJobs()).toBe(0);
    expect(allCalls()).toHaveLength(calls);
  });
  it("AC5 the Server Action retrySongAction answers the same shape", async () => {
    await failed({ oembed404: true });
    await add();
    await drain();
    install();
    expect(await retrySongAction(VIDEO)).toEqual({
      ok: true,
      progress: { step: "fetching", songId: VIDEO },
    });
    expect(await retrySongAction("abc")).toEqual({ ok: false, code: "notFound" });
  });
});

describe("S-038 AC6 waiting for the translation", () => {
  it("AC6 a translator that is unavailable leaves the song waiting with its reason", async () => {
    translatorOn();
    install(() => unavailable503());
    await add();
    await drain();
    const progress = await getSongProgress(VIDEO, NOW);
    expect(progress).toEqual({
      step: "waiting",
      songId: VIDEO,
      reason: "translatorUnavailable",
      translatorConfigured: true,
    });
    noLeaks(progress);
    expect(fake.geminiCalls).toHaveLength(1); // no loop, nothing else asked
  });
  it("AC6 a quota answer gives retryAfter, and an early retry makes no call", async () => {
    translatorOn();
    install((call) => (call.n === 1 ? retryInfo429(37) : geminiValid(call.units)));
    await add();
    await drain();
    const retryAfter = new Date(NOW.getTime() + 37_000).toISOString();
    expect(await getSongProgress(VIDEO, NOW)).toEqual({
      step: "waiting",
      songId: VIDEO,
      reason: "translatorQuotaExceeded",
      translatorConfigured: true,
      retryAfter,
    });
    const early = await retrySongTranslation(VIDEO, { schedule });
    expect(early).toEqual({
      ok: true,
      progress: {
        step: "waiting",
        songId: VIDEO,
        reason: "translatorQuotaExceeded",
        translatorConfigured: true,
        retryAfter,
      },
    });
    await drain();
    expect(fake.geminiCalls).toHaveLength(1);
  });
  it("AC6 one retry click asks for one new attempt, goes to translating and publishes", async () => {
    translatorOn();
    install((call) => (call.n === 1 ? unavailable503() : geminiValid(call.units)));
    await add();
    await drain();
    expect(fake.geminiCalls).toHaveLength(1);
    const later = new Date(NOW.getTime() + 61_000); // past the 60 s wait a Google 503 sets (S-035)
    vi.setSystemTime(later);

    expect(await retrySongTranslation(VIDEO, { schedule })).toEqual({
      ok: true,
      progress: { step: "translating", songId: VIDEO },
    });
    // a second click while it runs does not start another attempt
    expect(await retrySongTranslation(VIDEO, { schedule })).toEqual({
      ok: true,
      progress: { step: "translating", songId: VIDEO },
    });
    await drain();
    expect(fake.geminiCalls).toHaveLength(2);
    expect(await getSongProgress(VIDEO, later)).toMatchObject({ step: "published" });
  });
  it("AC6 a song saved before the translator was set up is waiting and its retry starts an attempt", async () => {
    await add();
    await drain(); // pendingTranslation, no translation record, translator off
    translatorOn();
    install((call) => geminiValid(call.units));
    expect(await getSongProgress(VIDEO, NOW)).toEqual({
      step: "waiting",
      songId: VIDEO,
      translatorConfigured: true,
    });
    expect(await retrySongTranslation(VIDEO, { schedule })).toEqual({
      ok: true,
      progress: { step: "translating", songId: VIDEO },
    });
    await drain();
    expect(fake.geminiCalls).toHaveLength(1);
    expect(await getSongProgress(VIDEO, NOW)).toMatchObject({ step: "published" });
  });
  it("AC6 the Server Action retryTranslationAction answers the same shape", async () => {
    translatorOn();
    install((call) => (call.n === 1 ? unavailable503() : geminiValid(call.units)));
    await add();
    await drain();
    vi.setSystemTime(new Date(NOW.getTime() + 61_000)); // past the 60 s wait a Google 503 sets (S-035)
    expect(await retryTranslationAction(VIDEO)).toEqual({
      ok: true,
      progress: { step: "translating", songId: VIDEO },
    });
    expect(await retryTranslationAction("abc")).toEqual({ ok: false, code: "notFound" });
    await drain();
    expect(fake.geminiCalls).toHaveLength(2);
  });
  it("AC6 with no automatic translator a retry is refused and nothing is requested", async () => {
    await add();
    await drain();
    expect(await retrySongTranslation(VIDEO, { schedule })).toEqual({
      ok: false,
      code: "notAllowed",
    });
    expect(await retrySongTranslation("zzzZZZ99_-y", { schedule })).toEqual({
      ok: false,
      code: "notFound",
    });
    await drain();
    expect(allCalls().some((c) => c.url.includes(GEMINI_HOST))).toBe(false);
  });
  it("AC6 nothing retries by itself, whatever the time", async () => {
    translatorOn();
    install(() => unavailable503());
    await add();
    await drain();
    vi.setSystemTime(new Date(NOW.getTime() + 24 * 3_600_000));
    await getSongProgress(VIDEO, new Date());
    await drain();
    expect(fake.geminiCalls).toHaveLength(1);
    expect(queuedJobs()).toBe(0);
  });
});

describe("S-038 AC7 duplicate song", () => {
  it("AC7 a published song is not created again", async () => {
    await publishSong(publishedFixture);
    const url = `https://www.youtube.com/watch?v=${publishedFixture._id}`;
    expect(await add(form({ youtubeUrl: url, lrclib: "9001" }))).toEqual({
      ok: true,
      songId: publishedFixture._id,
      started: false,
    });
    expect(await stored()).toBe(0);
    expect(allCalls()).toHaveLength(0);
    expect(queuedJobs()).toBe(0);
  });
  it("AC7 a song that is already waiting is not created again nor fetched again", async () => {
    await add();
    await drain();
    const calls = allCalls().length;
    expect(await add()).toEqual({ ok: true, songId: VIDEO, started: false });
    expect(await stored()).toBe(1);
    expect(queuedJobs()).toBe(0);
    expect(allCalls()).toHaveLength(calls);
  });
  it("AC7 a song still being fetched is not created again", async () => {
    await add();
    expect(await add()).toEqual({ ok: true, songId: VIDEO, started: false });
    expect(queuedJobs()).toBe(1);
  });
  it("AC7 the Server Action redirects with existing=1 when nothing was started", async () => {
    await add();
    await drain();
    expect(await redirectOf(() => addSongAction(null, goodForm()))).toBe(
      `/songs/new/${VIDEO}?existing=1`,
    );
    expect(await stored()).toBe(1);
  });
  it("AC7 a failed song is the one exception: it starts again", async () => {
    vi.stubGlobal("fetch", async () => reply({ error: "down" }, 404));
    await add();
    await drain();
    expect((await getSongProgress(VIDEO, NOW)) as { step: string }).toMatchObject({
      step: "failed",
    });
    install();
    expect(await add()).toEqual({ ok: true, songId: VIDEO, started: true });
    await drain();
    expect(await record()).toMatchObject({ status: "pendingTranslation", attempt: 2 });
    expect(await stored()).toBe(1);
  });
});

describe("S-038 AC9 secrets and private data stay on the server", () => {
  it("AC9 every result of the flow carries codes and ids only", async () => {
    translatorOn();
    install((call) => (call.n === 1 ? unavailable503() : geminiValid(call.units)));
    const results: unknown[] = [];
    const logs = await captureLogs(async () => {
      results.push(await add(goodForm({ title: "Owner Title" })));
      results.push(await getSongProgress(VIDEO, NOW));
      await drain();
      results.push(await getSongProgress(VIDEO, NOW));
      results.push(await retrySongTranslation(VIDEO, { schedule }));
      results.push(await retryTranslationAction(VIDEO));
      results.push(await retrySongAction(VIDEO));
      results.push(await add(goodForm({ youtubeUrl: "nope" })));
      await drain();
      results.push(await getSongProgress(VIDEO, NOW));
    });
    for (const result of results) {
      noLeaks(result);
      expect(JSON.stringify(result)).not.toContain("Owner Title");
    }
    // logs: no key, token, provider text, lyric or Spanish line (error names and codes only)
    for (const secret of [DUMMY_KEY, BODY_MARKER, "Owner Title", ...everyLyric])
      expect(logs).not.toContain(secret);
  });
  it("AC9 the action state refills the typed strings only on invalid input", async () => {
    const result = await add(goodForm({ youtubeUrl: "nope", title: "Typed" }));
    expect(result).toMatchObject({
      ok: false,
      values: { youtubeUrl: "nope", title: "Typed", lrclib: String(LRCLIB_ID) },
    });
    noLeaks({ ...result, values: undefined });
  });
});

describe("S-018 AC7 only admins add songs (replaces S-038 AC10)", () => {
  type Who = [string, () => Promise<unknown>, { ok: false; code: string }];
  const as = (role: "user" | "none"): (() => Promise<unknown>) =>
    role === "user"
      ? async () => {
          resetJar();
          await signInAs("user");
        }
      : async () => resetJar();
  const cases: Who[] = [
    ["a signed-in user", as("user"), { ok: false, code: "forbidden" }],
    ["nobody (no cookie)", as("none"), { ok: false, code: "unauthenticated" }],
  ];
  it.each(cases)(
    "AC7 %s: every service says so before looking at the input",
    async (_who, setup, refusal) => {
      await setup();
      const garbage = form({ youtubeUrl: "\u0000", lrclib: "{}" });
      expect(await add(garbage)).toEqual(refusal);
      expect(await add()).toEqual(refusal);
      expect(await retrySong(VIDEO, { schedule })).toEqual(refusal);
      expect(await retrySongTranslation(VIDEO, { schedule })).toEqual(refusal);
      expect(await stored()).toBe(0);
      expect(queuedJobs()).toBe(0);
      expect(allCalls()).toHaveLength(0); // no LRCLIB, YouTube or Gemini request
    },
  );
  it.each(cases)(
    "AC7 %s: the Server Actions themselves refuse: no redirect, no record, no fetch",
    async (_who, setup, refusal) => {
      await setup();
      let result: unknown;
      const target = await redirectOf(async () => {
        result = await addSongAction(null, goodForm());
      });
      expect(target).toBeUndefined();
      expect(result).toEqual(refusal);
      expect(await retrySongAction(VIDEO)).toEqual(refusal);
      expect(await retryTranslationAction(VIDEO)).toEqual(refusal);
      expect(await stored()).toBe(0);
      expect(allCalls()).toHaveLength(0);
    },
  );
  it("AC7 a refusal touches nothing: no new outgoing request, the stored record is unchanged", async () => {
    await add();
    await drain();
    const calls = allCalls().length;
    const before = await record();
    resetJar();
    await signInAs("user");
    expect(await retrySongTranslation(VIDEO, { schedule })).toEqual({
      ok: false,
      code: "forbidden",
    });
    expect(await retrySong(VIDEO, { schedule })).toEqual({ ok: false, code: "forbidden" });
    expect(allCalls()).toHaveLength(calls);
    expect(await record()).toEqual(before);
  });
  it("AC7 an admin works as in S-038 (same ingestion flow)", async () => {
    expect(await add()).toMatchObject({ ok: true, started: true });
    await drain();
    expect(await record()).toMatchObject({ status: expect.any(String) });
  });
  it("AC15 a demoted admin loses the add flow on the very next call", async () => {
    expect(await add()).toMatchObject({ ok: true });
    await (await getDb()).collection("users").updateMany({}, { $set: { role: "user" } });
    expect(await add(goodForm({ title: "Again" }))).toEqual({ ok: false, code: "forbidden" });
  });
});

describe("S-018 AC8 the env flag has no effect any more", () => {
  const flags: (string | undefined)[] = [undefined, "", "yes", "no", "Yes", "true"];
  it.each(flags)("AC8 SONGS_ADD_FROM_BROWSER=%j never lets a plain user in", async (value) => {
    vi.stubEnv("SONGS_ADD_FROM_BROWSER", value);
    resetJar();
    await signInAs("user");
    expect(await add()).toEqual({ ok: false, code: "forbidden" });
    expect(await stored()).toBe(0);
    expect(allCalls()).toHaveLength(0);
  });
  it.each(flags)("AC8 SONGS_ADD_FROM_BROWSER=%j never lets nobody in", async (value) => {
    vi.stubEnv("SONGS_ADD_FROM_BROWSER", value);
    resetJar();
    expect(await add()).toEqual({ ok: false, code: "unauthenticated" });
    expect(await stored()).toBe(0);
  });
  it.each(flags)("AC8 an admin adds songs with SONGS_ADD_FROM_BROWSER=%j", async (value) => {
    vi.stubEnv("SONGS_ADD_FROM_BROWSER", value);
    expect(await add()).toMatchObject({ ok: true });
    expect(await stored()).toBe(1);
  });
  it("AC8 the add services do not read the flag at all", async () => {
    const { readFileSync } = await import("node:fs");
    for (const file of [
      "src/server/auth/songs-add-gate.ts",
      "src/server/services/songs/browser.ts",
    ])
      expect(readFileSync(file, "utf8"), file).not.toContain("SONGS_ADD_FROM_BROWSER");
  });
});
