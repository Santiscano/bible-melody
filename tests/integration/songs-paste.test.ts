// S-046: the two paste actions against an in-memory MongoDB. INVENTED lyrics only; YouTube and
// Gemini are fakes, so nothing here reaches the network.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/songs/route";
import { getDb } from "@/server/db/client";
import { finishAttempt } from "@/server/repositories/song-ingestions";
import { publishSong } from "@/server/repositories/songs";
import { mineLyric } from "@/server/services/learning";
import { getSongView } from "@/server/services/songs";
import { getSongProgress } from "@/server/services/songs/progress";
import { resetJar, signInAs, learnerDataSnapshot } from "../helpers/auth";
import { setupTestDb } from "../helpers/db";
import { song as lrclibSong } from "../helpers/fixtures";
import {
  DUMMY_KEY,
  NOW,
  geminiFake,
  loadGate,
  unavailable503,
  type Responder,
} from "../helpers/gemini-fake";
import {
  BOOKLET,
  BY_EAR,
  LICENSE,
  SITE,
  loadPasteActions,
  type Input,
  type Origin,
} from "../helpers/paste";
import {
  LYRICS,
  SPANISH,
  TOKEN,
  VIDEO,
  VIDEO_URL,
  addBody,
  captureLogs,
  drain,
  fakeFetch,
  oembedFixture,
  postRequest,
  queuedJobs,
  reply,
} from "../helpers/songs-api";

vi.mock("next/headers", async () => (await import("../helpers/auth")).nextHeadersMock);
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (await import("../helpers/songs-api")).after,
}));

setupTestDb();

/** Three lines; the first one is sung again at the end. Blank rows and stray spaces on purpose. */
const PASTED = `${LYRICS[0]}\r\n\r\n  ${LYRICS[1]}  \n\n${LYRICS[0]}\n`;
const EXPECTED_LINES = [
  { idx: 0, startMs: 5000, endMs: 9500, textEn: LYRICS[0] },
  { idx: 1, startMs: 9500, endMs: 14_000, textEn: LYRICS[1] },
  { idx: 2, startMs: 14_000, endMs: 18_000, textEn: LYRICS[0] },
];
const input = (over: Record<string, unknown> = {}): Input => ({
  youtubeUrl: VIDEO_URL,
  title: "Quiet Harbor Demo",
  artist: "Nobody Band",
  lyrics: PASTED,
  origin: SITE,
  startsMs: [5000, 9500, 14_000],
  durationMs: 60_000,
  ...over,
});

let fake: ReturnType<typeof geminiFake>;
function install(respond?: Responder) {
  fake = geminiFake(respond);
  vi.stubGlobal("fetch", fake.fetch);
}
const requests = () => fake.base.calls.length + fake.geminiCalls.length;
const gemini = (on: boolean) => {
  vi.stubEnv("GEMINI_API_KEY", on ? DUMMY_KEY : "");
  vi.stubEnv("GEMINI_LYRICS_OPT_IN", on ? "yes" : "no");
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  resetJar();
  vi.stubEnv("SONGS_API_TOKEN", TOKEN);
  vi.stubEnv("GEMINI_MODEL", undefined);
  vi.stubEnv("GEMINI_DAILY_CALL_CAP", undefined);
  gemini(true);
  await (await loadGate()).resetTranslatorGateForTests({ gapMs: 0 });
  install();
  await signInAs("admin");
});
afterEach(async () => {
  await drain();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const save = async (value: unknown = input()) =>
  (await loadPasteActions()).savePastedSongAction(value);
const check = async (value: unknown = input()) =>
  (await loadPasteActions()).checkPastedSongAction(value);
const collection = async (name: string) => (await getDb()).collection(name);
const record = async (id = VIDEO) =>
  (await collection("song_ingestions")).findOne({ _id: id as never });
const songDoc = async (id = VIDEO) => (await collection("songs")).findOne({ _id: id as never });
const count = async (name: string) => (await collection(name)).countDocuments();
const pastedLyrics = (origin: Origin) => ({
  source: "pasted",
  origin,
  fetchedAt: NOW,
  license: LICENSE,
});
const noLyricIn = (text: string) => {
  for (const line of [...LYRICS, ...SPANISH.values()]) expect(text).not.toContain(line);
};
const seed = async (status: string, over: Record<string, unknown> = {}) =>
  (await collection("song_ingestions")).insertOne({
    _id: VIDEO as never,
    status,
    attempt: 1,
    request: { lrclibId: 9001 },
    offsetMs: 0,
    startedAt: NOW,
    updatedAt: NOW,
    ...over,
  });
const failed = () => seed("failed", { reason: "lyricsNotFound", candidateIds: [1, 2] });

describe("S-046 AC1 paste, save, translate, publish and mine", () => {
  it.each([
    ["an official site", SITE],
    ["a booklet", BOOKLET],
    ["by ear", BY_EAR],
  ])("AC1 publishes the tapped lines with %s as the origin", async (_n, origin) => {
    expect(await save(input({ origin }))).toEqual({ ok: true, songId: VIDEO });
    await drain();

    const published = (await songDoc())!;
    expect(published).toMatchObject({
      youtubeVideoId: VIDEO,
      title: "Quiet Harbor Demo",
      artist: "Nobody Band",
      channelTitle: oembedFixture.author_name,
      offsetMs: 0,
      video: { url: VIDEO_URL, title: oembedFixture.title, fetchedAt: NOW },
    });
    expect(published.lines).toMatchObject(
      EXPECTED_LINES.map((l) => ({ ...l, textEs: SPANISH.get(l.textEn) })),
    );
    expect(published.lyrics).toEqual(pastedLyrics(origin));
    expect((await record())!.status).toBe("published");
    expect((await record())!.source).toBeUndefined();

    const view = await getSongView(VIDEO);
    expect(view).toMatchObject({ credit: origin });
  });
  it("AC1 a mined line keeps the pasted provenance on its card (P3)", async () => {
    await save();
    await drain();
    expect(await mineLyric({ songId: VIDEO, lineIdx: 1 }, NOW)).toEqual({
      ok: true,
      created: true,
    });
    const card = (await (await collection("cards")).findOne({}))!;
    expect(card.snapshot.textEn).toBe(LYRICS[1]);
    expect(card.snapshot.lyrics).toEqual(pastedLyrics(SITE));
  });
});

describe("S-046 AC14 a song from LRCLIB keeps its view and card", () => {
  it("AC14 the song page gets no pasted credit and the card keeps the LRCLIB provenance", async () => {
    await publishSong(lrclibSong);
    expect((await getSongView(lrclibSong._id))!.credit).toBeUndefined();
    await mineLyric({ songId: lrclibSong._id, lineIdx: 0 }, NOW);
    const card = (await (await collection("cards")).findOne({}))!;
    expect(card.snapshot.lyrics).toEqual({
      source: "lrclib",
      lrclibId: 1,
      fetchedAt: lrclibSong.lyrics.fetchedAt,
    });
  });
});

describe("S-046 AC1 what is stored and what leaves the server", () => {
  it("AC1 P4 P11 the waiting record holds only these fields", async () => {
    gemini(false);
    await save();
    const stored = (await record())!;
    expect(stored).toEqual({
      _id: VIDEO,
      status: "pendingTranslation",
      attempt: 1,
      request: { title: "Quiet Harbor Demo", artist: "Nobody Band" },
      title: "Quiet Harbor Demo",
      artist: "Nobody Band",
      offsetMs: 0,
      lineCount: 3,
      source: {
        videoId: VIDEO,
        videoUrl: VIDEO_URL,
        videoTitle: oembedFixture.title,
        channelTitle: oembedFixture.author_name,
        fetchedAt: NOW,
        pasted: SITE,
        lines: EXPECTED_LINES,
      },
      startedAt: NOW,
      updatedAt: NOW,
    });
    expect(await count("songs")).toBe(0);
  });
  it("AC1 the last line ends with the video when that is under 4 seconds away", async () => {
    gemini(false);
    await save(input({ durationMs: 15_200 }));
    expect((await record())!.source.lines.at(-1).endMs).toBe(15_200);
  });
  it("AC1 P3 P6 asks YouTube once, never LRCLIB or the origin URL", async () => {
    await save();
    await drain();
    expect(fake.base.oembedCalls()).toHaveLength(1);
    expect(fake.base.calls).toHaveLength(1);
    expect(fake.geminiCalls.length).toBeGreaterThan(0);
  });
  it("AC1 P7 Gemini receives lyric lines only", async () => {
    await save();
    await drain();
    for (const call of fake.geminiCalls) {
      expect(call.body).toContain(LYRICS[0]);
      for (const private_ of [
        "Quiet Harbor Demo",
        "Nobody Band",
        SITE.detail!,
        "band.example.test",
        VIDEO,
        oembedFixture.title,
      ])
        expect(call.body).not.toContain(private_);
    }
  });
});

describe("S-046 AC7 the server checks everything again", () => {
  it.each([
    ["youtubeUrl", { youtubeUrl: "https://example.com/x" }],
    ["title", { title: "  " }],
    ["artist", { artist: "" }],
    ["lyrics", { lyrics: "\n \n" }],
    ["lyrics", { lyrics: Array(201).fill("la").join("\n") }],
    ["lyrics", { lyrics: "a".repeat(201) }],
    ["originKind", { origin: undefined }],
    ["originKind", { origin: { kind: "other", detail: "x" } }],
    ["originDetail", { origin: { kind: "booklet", detail: "" } }],
    ["originDetail", { origin: { kind: "officialSite", url: "https://a.example.test/" } }],
    ["originUrl", { origin: { kind: "officialSite", detail: "Site" } }],
    ["originUrl", { origin: { ...SITE, url: "javascript:alert(1)" } }],
  ])("AC7 names %s, stores nothing and asks nobody", async (field, over) => {
    for (const result of [await check(input(over)), await save(input(over))])
      expect(result).toEqual({ ok: false, code: "invalidInput", fields: [field] });
    expect(await count("song_ingestions")).toBe(0);
    expect(requests()).toBe(0);
  });
  it("AC7 names every problem field at once, and never answers with the lyrics", async () => {
    const result = await save(input({ title: "", artist: "", youtubeUrl: "x" }));
    expect(result).toMatchObject({ ok: false, code: "invalidInput" });
    expect((result as { fields: string[] }).fields.sort()).toEqual([
      "artist",
      "title",
      "youtubeUrl",
    ]);
    noLyricIn(JSON.stringify(result));
  });
  it("AC7 a request that is not a song at all is invalid input", async () => {
    expect(await save(null)).toMatchObject({ ok: false, code: "invalidInput" });
    expect(await count("song_ingestions")).toBe(0);
  });
  it.each([
    ["the same time twice", [5000, 9500, 9500]],
    ["a time that goes back", [5000, 14_000, 9500]],
    ["a negative time", [-1, 9500, 14_000]],
    ["a fraction of a millisecond", [5000.5, 9500, 14_000]],
    ["a time over 6 hours", [5000, 9500, 6 * 3_600_000 + 1]],
    ["a last time at the end of the video", [5000, 9500, 60_000]],
    ["more times than lines", [5000, 9500, 14_000, 20_000]],
  ])("AC7 refuses %s as badTimes", async (_n, startsMs) => {
    const durationMs = startsMs.some((t) => t > 3_600_000) ? 30_000_000 : 60_000;
    expect(await save(input({ startsMs, durationMs }))).toEqual({ ok: false, code: "badTimes" });
    expect(await count("song_ingestions")).toBe(0);
    expect(requests()).toBe(0);
  });
  it.each([
    [[5000], 2],
    [[5000, 9500], 1],
    [[], 3],
  ])("AC6 with times %j says %i lines are missing", async (startsMs, missing) => {
    expect(await save(input({ startsMs }))).toEqual({ ok: false, code: "missingTimes", missing });
    expect(await count("song_ingestions")).toBe(0);
    expect(requests()).toBe(0);
  });
  it("AC5 AC7 'Continuar' stores nothing and asks nobody", async () => {
    expect(await check()).toEqual({ ok: true, songId: VIDEO });
    expect(await count("song_ingestions")).toBe(0);
    expect(requests()).toBe(0);
    expect(queuedJobs()).toBe(0);
  });
});

describe("S-046 AC8 one song per video", () => {
  const states: [string, () => Promise<unknown>, string][] = [
    [
      "published",
      () => publishSong({ ...lrclibSong, _id: VIDEO, youtubeVideoId: VIDEO }),
      "published",
    ],
    ["marked published", () => seed("published"), "published"],
    ["pendingTranslation", () => seed("pendingTranslation", { lineCount: 3 }), "waiting"],
    ["ingested a moment ago", () => seed("ingested"), "fetching"],
  ];
  it.each(states)(
    "AC8 a video whose song is %s is a duplicate, with its state",
    async (_n, arrange, step) => {
      gemini(false);
      await arrange();
      const before = await learnerDataSnapshot();
      for (const result of [await check(), await save()]) {
        expect(result).toMatchObject({
          ok: false,
          code: "duplicate",
          progress: { step, songId: VIDEO },
        });
        noLyricIn(JSON.stringify(result));
        expect(JSON.stringify(result)).not.toContain("Test Song");
      }
      expect(await learnerDataSnapshot()).toEqual(before);
      expect(requests()).toBe(0);
    },
  );
  it("AC8 the answer for a published song carries its link", async () => {
    await publishSong({ ...lrclibSong, _id: VIDEO, youtubeVideoId: VIDEO });
    expect(await save()).toMatchObject({ progress: { href: `/songs/${VIDEO}` } });
  });
  it("AC8 of two saves at once one wins and leaves one record", async () => {
    gemini(false);
    const results = await Promise.all([
      save(input({ title: "First" })),
      save(input({ title: "Second" })),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toMatchObject({ code: "duplicate" });
    expect(await count("song_ingestions")).toBe(1);
    expect((await record())!.title).toBe(results[0].ok ? "First" : "Second");
  });
  it("AC8 a song published while YouTube answers is a duplicate, and nothing is stored", async () => {
    vi.stubGlobal("fetch", async (...args: Parameters<typeof fetch>) => {
      await publishSong({ ...lrclibSong, _id: VIDEO, youtubeVideoId: VIDEO });
      return fake.fetch(...args);
    });
    expect(await save()).toMatchObject({ ok: false, code: "duplicate" });
    expect(await count("song_ingestions")).toBe(0);
    expect(queuedJobs()).toBe(0);
  });
  it("AC8 a repeated save answers duplicate and keeps the first record", async () => {
    gemini(false);
    await save();
    const first = await record();
    expect(await save()).toMatchObject({ ok: false, code: "duplicate" });
    expect(await record()).toEqual(first);
  });
});

describe("S-046 AC9 a video that failed with LRCLIB", () => {
  it("AC9 is accepted, replaces the failed attempt and ends in one published song", async () => {
    await failed();
    expect(await check()).toEqual({ ok: true, songId: VIDEO });
    expect(await save()).toEqual({ ok: true, songId: VIDEO });
    const replaced = (await record())!;
    expect(replaced.attempt).toBe(2);
    expect(replaced).not.toHaveProperty("reason");
    expect(replaced).not.toHaveProperty("candidateIds");
    expect(replaced.request).toEqual({ title: "Quiet Harbor Demo", artist: "Nobody Band" });
    await drain();
    expect(await count("song_ingestions")).toBe(1);
    expect(await count("songs")).toBe(1);
    expect((await songDoc())!.lyrics).toEqual(pastedLyrics(SITE));
  });
  it("AC9 the reason of an old failed translation does not stay on the new attempt", async () => {
    gemini(false);
    await seed("failed", {
      reason: "internalError",
      translation: { state: "failed", attempt: 3, reason: "translationInvalid" },
    });
    expect(await save()).toEqual({ ok: true, songId: VIDEO });
    expect(await record()).not.toHaveProperty("translation");
  });
  it("AC9 two saves at once over a failed record: one wins", async () => {
    gemini(false);
    await failed();
    const results = await Promise.all([save(), save()]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect((await record())!.attempt).toBe(2);
  });
  it("AC9 replaces an attempt interrupted more than 5 minutes ago", async () => {
    gemini(false);
    await seed("ingested", { updatedAt: new Date(NOW.getTime() - 5 * 60_000 - 1) });
    expect(await save()).toEqual({ ok: true, songId: VIDEO });
    expect(await record()).toMatchObject({ status: "pendingTranslation", attempt: 2 });
  });
  it("AC9 a late LRCLIB worker cannot overwrite the pasted song", async () => {
    gemini(false);
    await POST(postRequest(addBody())); // the LRCLIB job stays queued
    vi.setSystemTime(new Date(NOW.getTime() + 6 * 60_000));
    expect(await save()).toEqual({ ok: true, songId: VIDEO });
    const pasted = await record();
    expect(await finishAttempt(VIDEO, 1, { ok: false, reason: "lyricsNotFound" }, NOW)).toBe(false);
    await drain();
    expect(await record()).toEqual(pasted);
    expect(fake.base.lrclibCalls()).toEqual([]);
  });
});

describe("S-046 AC10 YouTube does not give the video", () => {
  it.each([
    ["refuses it", () => reply("Not found", 404)],
    ["does not allow it", () => reply("Unauthorized", 401)],
    [
      "does not answer",
      () => {
        throw new TypeError("fetch failed");
      },
    ],
  ])("AC10 when YouTube %s nothing is stored", async (_n, oembed) => {
    vi.stubGlobal("fetch", fakeFetch({ oembed }).fetch);
    expect(await save()).toEqual({ ok: false, code: "videoUnavailable" });
    expect(await count("song_ingestions")).toBe(0);
    expect(queuedJobs()).toBe(0);
  });
  it("AC10 a failed attempt stays as it was", async () => {
    await failed();
    const before = await record();
    vi.stubGlobal("fetch", fakeFetch({ oembed: () => reply("no", 404) }).fetch);
    expect(await save()).toEqual({ ok: false, code: "videoUnavailable" });
    expect(await record()).toEqual(before);
  });
});

describe("S-046 AC11 nobody but an admin, and no lyrics in answers or logs", () => {
  it.each([
    ["a visitor", async () => resetJar(), "unauthenticated"],
    ["a signed-in user", async () => void (await signInAs("user")), "forbidden"],
  ])("AC11 %s: nothing stored, no request, no lyric", async (_n, who, code) => {
    await who();
    const logged = await captureLogs(async () => {
      for (const result of [await check(), await save()])
        expect(result).toEqual({ ok: false, code });
    });
    noLyricIn(logged);
    expect(await count("song_ingestions")).toBe(0);
    expect(requests()).toBe(0);
  });
  it("AC11 saving, translating, a duplicate and a refusal log no lyric", async () => {
    const logged = await captureLogs(async () => {
      const results = [await save()];
      await drain();
      results.push(await save(), await save(input({ startsMs: [1] })));
      noLyricIn(JSON.stringify(results));
    });
    noLyricIn(logged);
    expect(logged).not.toContain(SITE.detail);
  });
});

describe("S-046 AC13 the automatic translation cannot run", () => {
  it("AC13 without a translator the song waits like any other", async () => {
    gemini(false);
    await save();
    await drain();
    expect(await getSongProgress(VIDEO)).toEqual({
      step: "waiting",
      songId: VIDEO,
      translatorConfigured: false,
    });
    expect((await record())!.source.lines).toEqual(EXPECTED_LINES);
  });
  it("AC13 after a failed attempt it shows the reason, and the retry publishes the same times", async () => {
    install(() => unavailable503());
    await save();
    await drain();
    expect(await getSongProgress(VIDEO)).toMatchObject({
      step: "waiting",
      reason: "translatorUnavailable",
    });
    expect((await record())!.source.lines).toEqual(EXPECTED_LINES);

    vi.setSystemTime(new Date(NOW.getTime() + 24 * 3_600_000));
    install();
    await signInAs("admin");
    const { retryTranslationAction } = await import("@/app/(app)/songs/new/[id]/actions");
    expect(await retryTranslationAction(VIDEO)).toMatchObject({ ok: true });
    await drain();
    expect((await songDoc())!.lines).toMatchObject(EXPECTED_LINES);
  });
});
