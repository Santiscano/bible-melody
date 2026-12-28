// S-035 T1: automatic EN->ES translation with the Gemini free tier. INVENTED lyrics only, a fake
// Gemini fetch with canned answers, an in-memory MongoDB. No test here can reach Google.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/songs/[id]/route";
import { POST } from "@/app/api/songs/route";
import { Song } from "@/schemas/content";
import { getDb } from "@/server/db/client";
import { listSongs } from "@/server/repositories/songs";
import { publishSongFiles, pullSong } from "../../scripts/content/lib/songs";
import { setupTestDb } from "../helpers/db";
import {
  BODY_MARKER,
  DUMMY_KEY,
  GEMINI_HOST,
  LORD_LRCLIB_ID,
  LORD_LYRICS,
  LORD_SPANISH,
  NEXT_PACIFIC_MIDNIGHT,
  NOW,
  VIDEO,
  VIDEO_2,
  bare429,
  brokenReconstruction,
  dailyQuota429,
  deferred,
  denied403,
  geminiFake,
  geminiValid,
  loadClaims,
  loadGate,
  loadPrompt,
  loadSongsRepo,
  loadTranslationRoute,
  maxTokens,
  missingLine,
  notJson,
  recitation,
  retryInfo429,
  unavailable503,
  validLine,
  wrongGlossary,
  type Responder,
} from "../helpers/gemini-fake";
import {
  LYRICS,
  SPANISH,
  TOKEN,
  WRONG_TOKEN,
  addBody,
  captureLogs,
  drain,
  getRequest,
  idContext,
  postRequest,
} from "../helpers/songs-api";

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (await import("../helpers/songs-api")).after,
}));

setupTestDb();

const SECOND_URL = `https://www.youtube.com/watch?v=${VIDEO_2}`;
const MODEL_URL = new RegExp(
  `^https://${GEMINI_HOST.replaceAll(".", "\\.")}/v1beta/models/gemini-3\\.8-flash:generateContent$`,
);
const everyLyric = [...LYRICS, ...SPANISH.values(), ...LORD_LYRICS, ...LORD_SPANISH.values()];

let dir: string;
let fake: ReturnType<typeof geminiFake>;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  process.env.SONGS_API_TOKEN = TOKEN;
  vi.stubEnv("GEMINI_API_KEY", DUMMY_KEY);
  vi.stubEnv("GEMINI_LYRICS_OPT_IN", "yes");
  vi.stubEnv("GEMINI_MODEL", undefined);
  vi.stubEnv("GEMINI_DAILY_CALL_CAP", undefined);
  // The gate module exists from T4 on; before that only the no-key tests can run without it.
  await loadGate()
    .then((g) => g.resetTranslatorGateForTests({ gapMs: 0 }))
    .catch(() => {});
  dir = await mkdtemp(join(tmpdir(), "song-gemini-"));
  install();
});
afterEach(async () => {
  await drain();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

function install(respond?: Responder) {
  fake = geminiFake(respond);
  vi.stubGlobal("fetch", fake.fetch);
}
const record = async (id = VIDEO) =>
  (await (await getDb()).collection("song_ingestions").findOne({ _id: id as never }))!;
const songDoc = async (id = VIDEO) =>
  (await (await getDb()).collection("songs").findOne({ _id: id as never })) as
    (Song & { lines: { translation: Record<string, unknown>; textEs: string }[] }) | null;
const songCount = async () => (await getDb()).collection("songs").countDocuments();
const answerOf = async (res: Response) => ({ status: res.status, text: await res.text() });
const status = async (id = VIDEO) =>
  JSON.parse((await answerOf(await GET(getRequest(id), idContext(id)))).text);
const postTranslation = async (id = VIDEO, token: string | null = TOKEN) => {
  const { POST: route } = await loadTranslationRoute();
  const headers: Record<string, string> = {};
  if (token !== null) headers.authorization = `Bearer ${token}`;
  return route(
    new Request(`http://localhost:3000/api/songs/${id}/translation`, { method: "POST", headers }),
    idContext(id),
  );
};
/** Adds a song through the API and runs ingestion + the automatic translation step. */
async function add(extra: Record<string, unknown> = {}, url?: string) {
  const res = await POST(postRequest({ ...addBody(extra), ...(url ? { youtubeUrl: url } : {}) }));
  await drain();
  return res;
}
/** The in-session procedure: pull the lines, write the translation file, check and publish. */
async function sessionPublish(id = VIDEO) {
  await pullSong(id, { dir });
  const source = JSON.parse(await readFile(join(dir, id, "source.json"), "utf8")) as {
    lines: { idx: number; textEn: string }[];
  };
  await writeFile(
    join(dir, id, "translation.json"),
    JSON.stringify({
      method: "llm",
      model: "session",
      promptVersion: "v1",
      verses: source.lines.map((l) => {
        const { textEs, phrasePairs } = validLine({ ref: "x", textEn: l.textEn });
        return { ref: `${id}.${l.idx}`, textEs, phrasePairs };
      }),
    }),
  );
  return publishSongFiles(id, { dir });
}

describe("S-035 AC1 automatic translation publishes the song", () => {
  it("AC1 a song added through the API is published with Gemini provenance, keeping offset, title and artist", async () => {
    await add({ title: "My Title", artist: "My Artist", offsetMs: 1500 });

    expect(await status()).toMatchObject({ songId: VIDEO, status: "published", lineCount: 10 });
    const song = (await songDoc())!;
    expect(song).toMatchObject({ title: "My Title", artist: "My Artist", offsetMs: 1500 });
    expect(song.lines).toHaveLength(10);
    song.lines.forEach((line) => {
      expect(line.textEs.length).toBeGreaterThan(0);
      expect(line).toHaveProperty("phrasePairs");
      expect(line.translation).toMatchObject({
        method: "llm",
        model: "gemini-3.8-flash",
        promptVersion: "songs-v1",
        producer: "gemini",
        reviewed: false,
      });
      expect((line.translation as Record<string, unknown>).translatedAt).toEqual(NOW);
    });
    expect(song.lines[0].textEs).toBe(SPANISH.get(LYRICS[0]));
    // repeated chorus lines share one translation
    expect(song.lines[3].textEs).toBe(song.lines[0].textEs);
    expect(await listSongs()).toContainEqual(
      expect.objectContaining({ _id: VIDEO, title: "My Title", artist: "My Artist" }),
    );
    const saved = await record();
    expect(saved.status).toBe("published");
    expect(saved.source).toBeUndefined();
    expect(saved.translation).toBeUndefined();
  });
  it("AC1 one Gemini call carries only the four unique lines, under local indexes", async () => {
    await add({ title: "My Title", artist: "My Artist" });
    expect(fake.geminiCalls).toHaveLength(1);
    expect(fake.geminiCalls[0].units.map((u) => u.textEn)).toEqual(LYRICS);
    expect(fake.geminiCalls[0].units.map((u) => u.ref)).toEqual(["1", "2", "3", "4"]);
    expect((await loadPrompt()).PROMPT_VERSION).toBe("songs-v1");
  });
  it("AC1 the request has no video id, title, artist or LRCLIB id (G3) and the key is only in the header", async () => {
    await add({ title: "My Title", artist: "My Artist" });
    const call = fake.geminiCalls[0];
    for (const forbidden of [
      VIDEO,
      "My Title",
      "My Artist",
      "9001",
      "Invented Artist",
      "Invented Shore Song",
      "Invented Video Title",
    ])
      expect(call.body).not.toContain(forbidden);
    expect(call.headers["x-goog-api-key"]).toBe(DUMMY_KEY);
    expect(call.url).not.toMatch(/key=/i);
  });
});

describe("S-035 AC2 same shape as the in-session path", () => {
  it("AC2 a Gemini song and a session song have the same fields per line; only the provenance differs", async () => {
    await add(); // Gemini
    vi.stubEnv("GEMINI_API_KEY", "");
    await add({}, SECOND_URL); // waits, no key
    await sessionPublish(VIDEO_2);

    const gemini = (await songDoc(VIDEO))!;
    const session = (await songDoc(VIDEO_2))!;
    expect(Object.keys(gemini.lines[0]).sort()).toEqual(Object.keys(session.lines[0]).sort());
    expect(Object.keys(gemini).sort()).toEqual(Object.keys(session).sort());
    const extra = Object.keys(gemini.lines[0].translation).filter(
      (k) => !(k in session.lines[0].translation),
    );
    expect(extra.every((k) => k === "translatedAt")).toBe(true);
    expect(gemini.lines[0].translation.producer).toBe("gemini");
    expect(session.lines[0].translation.producer).toBe("session");
    expect(session.lines.map((l) => l.textEs)).toEqual(gemini.lines.map((l) => l.textEs));
    expect(await status(VIDEO_2)).toMatchObject({ status: "published" });
  });
});

describe("S-035 AC3 failed validation keeps the song waiting", () => {
  const cases: [string, Record<string, unknown>, (units: never) => Response, number, string][] = [
    ["a missing line", {}, (u) => missingLine(u), 2, "missing"],
    [
      "phrase pairs that do not rebuild the English",
      {},
      (u) => brokenReconstruction(u),
      2,
      "english-reconstruction",
    ],
    ["a wrong glossary term", { lrclibId: LORD_LRCLIB_ID }, (u) => wrongGlossary(u), 2, "glossary"],
    ["an answer that is not JSON", {}, () => notJson(), 1, ""],
    ["a MAX_TOKENS stop", {}, () => maxTokens(), 1, ""],
    ["a RECITATION stop", {}, () => recitation(), 1, ""],
  ];
  it.each(cases)(
    "AC3 %s: nothing is published and the song stays pendingTranslation",
    async (_n, extra, answer, calls, rule) => {
      install((c) => answer(c.units as never));
      let outputs = "";
      const logs = await captureLogs(async () => {
        outputs += (await answerOf(await POST(postRequest(addBody(extra))))).text;
        await drain();
        outputs += (await answerOf(await GET(getRequest(VIDEO), idContext(VIDEO)))).text;
      });

      expect(await songCount()).toBe(0);
      expect(await status()).toMatchObject({
        status: "pendingTranslation",
        reason: "translationInvalid",
      });
      expect(fake.geminiCalls).toHaveLength(calls); // one corrective re-ask at most, never a loop
      if (calls === 2) {
        expect(fake.geminiCalls[1].units).toHaveLength(1); // only the broken line is asked again
        expect(fake.geminiCalls[1].body).toContain(rule); // with the reason
      }
      // answers and logs: no lyric, no Spanish, no key, no raw Google text
      for (const [where, text] of [
        ["answer", outputs],
        ["log", logs],
      ])
        for (const secret of [...everyLyric, DUMMY_KEY, BODY_MARKER])
          expect(text, `${where} leaked ${secret}`).not.toContain(secret);
      // the waiting record keeps the English lines (the session needs them) but no Spanish
      const stored = JSON.stringify(await record());
      for (const secret of [...SPANISH.values(), ...LORD_SPANISH.values(), DUMMY_KEY, BODY_MARKER])
        expect(stored, `record leaked ${secret}`).not.toContain(secret);
    },
  );
  it("AC3 the corrective re-ask can repair a broken line and the song publishes (one re-ask, 2 calls)", async () => {
    install((c) => (c.n === 1 ? brokenReconstruction(c.units) : geminiValid(c.units)));
    await add();
    expect(fake.geminiCalls).toHaveLength(2);
    expect(fake.geminiCalls[1].units).toHaveLength(1);
    expect(fake.geminiCalls[1].body).toContain("english-reconstruction");
    expect(await status()).toMatchObject({ status: "published" });
  });
  it("AC3 after a failed attempt the in-session procedure publishes with the same result as before", async () => {
    install(() => notJson());
    await add({ title: "My Title" });
    expect(await songCount()).toBe(0);
    const song = await sessionPublish();
    expect(
      song.lines.every((l) => (l.translation as { producer?: string }).producer === "session"),
    ).toBe(true);
    expect(await status()).toMatchObject({ status: "published", lineCount: 10 });
    expect((await songDoc())!.lines[0].textEs).toBe(SPANISH.get(LYRICS[0]));
    expect((await record()).translation).toBeUndefined();
  });
});

describe("S-035 AC4 quota or rate limit keeps the song waiting", () => {
  const iso = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
  const rows: [string, () => Response, string, string | undefined][] = [
    ["429 with RetryInfo 37s", () => retryInfo429(37), "translatorQuotaExceeded", iso(37_000)],
    ["a bare 429", () => bare429(), "translatorQuotaExceeded", iso(60_000)],
    [
      "a daily-quota 429",
      () => dailyQuota429(),
      "translatorQuotaExceeded",
      NEXT_PACIFIC_MIDNIGHT.toISOString(),
    ],
    ["503", () => unavailable503(), "translatorUnavailable", undefined],
    ["403", () => denied403(), "translatorUnavailable", undefined],
  ];
  it.each(rows)(
    "AC4 %s: waits with a reason code and makes exactly one call, no loop",
    async (_n, answer, reason, retryAfter) => {
      install(() => answer());
      await add();
      expect(await songCount()).toBe(0);
      const s = await status();
      expect(s).toMatchObject({ status: "pendingTranslation", reason });
      expect(s.retryAfter).toBe(retryAfter);
      expect(fake.geminiCalls).toHaveLength(1);
      vi.setSystemTime(new Date(NOW.getTime() + 3_600_000)); // an hour later nothing retries by itself
      await drain();
      expect(fake.geminiCalls).toHaveLength(1);
    },
  );
  it("S-039 AC1 after a 503 a second song and an early retry read translatorUnavailable, not a quota", async () => {
    install(() => unavailable503());
    await add();
    await add({ lrclibId: LORD_LRCLIB_ID }, SECOND_URL); // inside the 60 s wait
    expect(fake.geminiCalls).toHaveLength(1);
    expect(await status(VIDEO_2)).toMatchObject({ reason: "translatorUnavailable" });
    expect(await (await postTranslation(VIDEO)).json()).toMatchObject({
      reason: "translatorUnavailable",
      retryAfter: iso(60_000),
    });
  });
  it("AC4 a second song inside the window makes zero calls; after the window an owner-triggered attempt publishes", async () => {
    install((c) => (c.n === 1 ? retryInfo429(37) : geminiValid(c.units)));
    await add();
    expect(fake.geminiCalls).toHaveLength(1);

    await add({ lrclibId: LORD_LRCLIB_ID }, SECOND_URL); // inside the 37 s window
    expect(fake.geminiCalls).toHaveLength(1);
    expect(await status(VIDEO_2)).toMatchObject({
      status: "pendingTranslation",
      reason: "translatorQuotaExceeded",
    });

    // the owner asks too early: answered, not claimed, no call
    const early = await postTranslation(VIDEO);
    expect(early.status).toBe(200);
    expect(await early.json()).toMatchObject({
      status: "pendingTranslation",
      reason: "translatorQuotaExceeded",
      retryAfter: iso(37_000),
    });
    expect(fake.geminiCalls).toHaveLength(1);

    vi.setSystemTime(new Date(NOW.getTime() + 38_000));
    const res = await postTranslation(VIDEO);
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({
      songId: VIDEO,
      status: "pendingTranslation",
      translating: true,
    });
    await drain();
    expect(fake.geminiCalls).toHaveLength(2);
    expect(await status()).toMatchObject({ status: "published" });
  });
  it("AC4 a network failure leaves the song waiting as translatorUnavailable", async () => {
    install(() => Promise.reject(new TypeError("fetch failed")) as never);
    await add();
    expect(await status()).toMatchObject({
      status: "pendingTranslation",
      reason: "translatorUnavailable",
    });
    expect(fake.geminiCalls).toHaveLength(1);
  });
});

describe("S-035 AC5 no key, no automatic attempt", () => {
  const off: [string, () => void][] = [
    ["unset", () => vi.stubEnv("GEMINI_API_KEY", undefined)],
    ["empty", () => vi.stubEnv("GEMINI_API_KEY", "")],
    ["blank", () => vi.stubEnv("GEMINI_API_KEY", "  ")],
    ["a cap of 0", () => vi.stubEnv("GEMINI_DAILY_CALL_CAP", "0")],
    // Licensing option B: a key alone never sends a lyric line.
    ["the opt-in missing", () => vi.stubEnv("GEMINI_LYRICS_OPT_IN", undefined)],
    ["the opt-in set to no", () => vi.stubEnv("GEMINI_LYRICS_OPT_IN", "no")],
    ["the opt-in set to YES", () => vi.stubEnv("GEMINI_LYRICS_OPT_IN", "YES")],
  ];
  it.each(off)(
    "AC5 with the key %s nothing leaves the server and the song waits as in S-034",
    async (_n, turnOff) => {
      turnOff();
      await add();
      expect(fake.geminiCalls).toHaveLength(0);
      expect(fake.base.calls.some((c) => new URL(c.url).hostname === GEMINI_HOST)).toBe(false);
      expect(await status()).toEqual({
        songId: VIDEO,
        status: "pendingTranslation",
        lineCount: 10,
      });
      expect((await record()).translation).toBeUndefined();
      expect(await songCount()).toBe(0);

      const res = await postTranslation(VIDEO);
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: "translatorNotConfigured" });
      expect(fake.geminiCalls).toHaveLength(0);
    },
  );
  it("AC5 the endpoint checks the token before anything else", async () => {
    vi.stubEnv("GEMINI_API_KEY", undefined);
    for (const token of [null, WRONG_TOKEN]) {
      const res = await postTranslation(VIDEO, token);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "unauthorized" });
      expect(res.headers.get("www-authenticate")).toBe("Bearer");
    }
  });
  it("AC5 an unknown or malformed id is a 404 and starts nothing", async () => {
    for (const id of [VIDEO_2, "bad"]) {
      const res = await postTranslation(id);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "notFound" });
    }
    expect(fake.geminiCalls).toHaveLength(0);
  });
});

describe("S-035 AC6 lyrics and key stay private", () => {
  it("AC6 no log line, answer or stored record shows lyrics, Spanish, the key or Google's body", async () => {
    let outputs = "";
    const grab = async (res: Response) => (outputs += `${res.status} ${await res.text()}\n`);
    install((c) => (c.n === 1 ? geminiValid(c.units) : retryInfo429(30)));
    const logs = await captureLogs(async () => {
      await grab(await POST(postRequest(addBody({ title: "T1", artist: "A1" }))));
      await drain();
      await grab(
        await POST(
          postRequest({ ...addBody({ lrclibId: LORD_LRCLIB_ID }), youtubeUrl: SECOND_URL }),
        ),
      );
      await drain();
      for (const id of [VIDEO, VIDEO_2]) {
        await grab(await GET(getRequest(id), idContext(id)));
        await grab(await postTranslation(id));
      }
      await drain();
    });
    expect(logs).toMatch(/\[songs-translate\]/);
    const stored = JSON.stringify(await record(VIDEO_2));
    for (const [where, text] of [
      ["log", logs],
      ["answer", outputs],
    ])
      for (const secret of [...everyLyric, DUMMY_KEY, BODY_MARKER, "RESOURCE_EXHAUSTED"])
        expect(text, `${where} leaked ${secret}`).not.toContain(secret);
    for (const secret of [DUMMY_KEY, BODY_MARKER, ...LORD_SPANISH.values(), ...SPANISH.values()])
      expect(stored, `record leaked ${secret}`).not.toContain(secret);
  });
  it("AC6 the lyrics go only to Gemini and only the song being translated", async () => {
    install(() => retryInfo429(0));
    await add(); // song 1 -> its 4 unique lines
    vi.setSystemTime(new Date(NOW.getTime() + 120_000));
    install();
    await add({ lrclibId: LORD_LRCLIB_ID }, SECOND_URL);
    expect(fake.geminiCalls).toHaveLength(1);
    expect(fake.geminiCalls[0].units.map((u) => u.textEn)).toEqual(LORD_LYRICS);
    for (const lyric of LYRICS) expect(fake.geminiCalls[0].body).not.toContain(lyric);
    // every request of the whole test went to the Gemini host or to the two S-034 sources
    const hosts = new Set(fake.base.calls.map((c) => new URL(c.url).hostname));
    expect([...hosts].every((h) => ["www.youtube.com", "lrclib.net"].includes(h))).toBe(true);
  });
});

describe("S-035 AC7 no duplicate or concurrent translation", () => {
  it("AC7 two simultaneous owner requests make one Gemini call: 202 and 200 translating", async () => {
    vi.stubEnv("GEMINI_API_KEY", undefined);
    await add(); // waits, nothing attempted
    vi.stubEnv("GEMINI_API_KEY", DUMMY_KEY);
    const [a, b] = await Promise.all([postTranslation(), postTranslation()]);
    expect([a.status, b.status].sort()).toEqual([200, 202]);
    const running = a.status === 200 ? a : b;
    expect(await running.json()).toMatchObject({ status: "pendingTranslation", translating: true });
    await drain();
    expect(fake.geminiCalls).toHaveLength(1);
    expect(await status()).toMatchObject({ status: "published" });
  });
  it("AC7 a request while the automatic step is running starts no second call", async () => {
    const gate = deferred<Response>();
    install(() => gate.promise);
    await POST(postRequest(addBody()));
    const job = drain();
    await vi.waitFor(() => expect(fake.geminiCalls).toHaveLength(1));
    const res = await postTranslation();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "pendingTranslation", translating: true });
    gate.resolve(geminiValid(fake.geminiCalls[0].units));
    await job;
    expect(fake.geminiCalls).toHaveLength(1);
    expect(await status()).toMatchObject({ status: "published" });
  });
  it("AC7 a published song is never translated again nor overwritten", async () => {
    vi.stubEnv("GEMINI_API_KEY", undefined);
    await add({ title: "Mine" });
    await sessionPublish();
    vi.stubEnv("GEMINI_API_KEY", DUMMY_KEY);
    const before = JSON.stringify(await songDoc());
    const res = await postTranslation();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ songId: VIDEO, status: "published" });
    await drain();
    expect(fake.geminiCalls).toHaveLength(0);
    expect(JSON.stringify(await songDoc())).toBe(before);
  });
  it("AC7 a song published in a session while Gemini was answering is not overwritten", async () => {
    const gate = deferred<Response>();
    install(() => gate.promise);
    await POST(postRequest(addBody({ title: "Mine" })));
    const job = drain();
    await vi.waitFor(() => expect(fake.geminiCalls).toHaveLength(1));
    await sessionPublish();
    gate.resolve(geminiValid(fake.geminiCalls[0].units));
    await job;
    const song = (await songDoc())! as unknown as {
      lines: { translation: Record<string, unknown> }[];
    };
    expect(
      song.lines.every((l) => (l.translation as Record<string, unknown>).producer === "session"),
    ).toBe(true);
    expect(song.lines.every((l) => l.translation.model === "session")).toBe(true);
    expect(await songCount()).toBe(1);
    expect(await status()).toMatchObject({ status: "published" });
  });
  it("AC7 an attempt stuck 'running' for over 10 minutes can be taken again; a fresh one cannot", async () => {
    vi.stubEnv("GEMINI_API_KEY", undefined);
    await add();
    vi.stubEnv("GEMINI_API_KEY", DUMMY_KEY);
    const col = (await getDb()).collection("song_ingestions");
    const running = (ageMs: number) =>
      col.updateOne(
        { _id: VIDEO as never },
        {
          $set: {
            translation: {
              state: "running",
              attempt: 1,
              startedAt: new Date(NOW.getTime() - ageMs),
              updatedAt: new Date(NOW.getTime() - ageMs),
            },
          },
        },
      );
    await running(60_000);
    const fresh = await postTranslation();
    expect(fresh.status).toBe(200);
    expect(await fresh.json()).toMatchObject({ translating: true });
    expect(fake.geminiCalls).toHaveLength(0);

    await running(11 * 60_000);
    expect((await postTranslation()).status).toBe(202);
    await drain();
    expect(fake.geminiCalls).toHaveLength(1);
    expect(await status()).toMatchObject({ status: "published" });
  });
  it("AC7 claim and finish are atomic: an old attempt cannot overwrite a newer one", async () => {
    vi.stubEnv("GEMINI_API_KEY", undefined);
    await add();
    const { claimTranslation, finishTranslation } = await loadClaims();
    const staleBefore = (at: Date) => new Date(at.getTime() - 10 * 60_000);
    expect(await claimTranslation(VIDEO, NOW, staleBefore(NOW))).toBe(1);
    expect(await claimTranslation(VIDEO, NOW, staleBefore(NOW))).toBeNull(); // running and fresh
    const later = new Date(NOW.getTime() + 11 * 60_000);
    expect(await claimTranslation(VIDEO, later, staleBefore(later))).toBe(2); // stale: taken over
    expect(await finishTranslation(VIDEO, 1, "translatorUnavailable")).toBe(false);
    expect((await record()).translation).toMatchObject({ state: "running", attempt: 2 });
    expect(await finishTranslation(VIDEO, 2, "translatorUnavailable")).toBe(true);
    expect((await record()).translation).toMatchObject({
      state: "failed",
      reason: "translatorUnavailable",
    });
    expect(await finishTranslation(VIDEO, 2, "translationInvalid")).toBe(false); // already finished
    expect(await claimTranslation(VIDEO, later, staleBefore(later))).toBe(3); // failed -> claimable
  });
  it("AC7 a song that is not pendingTranslation (failed ingestion) is never claimed", async () => {
    const { claimTranslation } = await loadClaims();
    await (await getDb()).collection("song_ingestions").insertOne({
      _id: VIDEO,
      status: "failed",
      reason: "lyricsNotFound",
      attempt: 1,
      request: { lrclibId: 1 },
      offsetMs: 0,
      startedAt: NOW,
      updatedAt: NOW,
    } as never);
    expect(await claimTranslation(VIDEO, NOW, NOW)).toBeNull();
  });
});

describe("S-035 AC7 insert-only publishing", () => {
  const golden = async () => {
    const raw = JSON.parse(
      await readFile(join(process.cwd(), "tests/fixtures/songs/golden-song.json"), "utf8"),
    );
    return Song.parse({
      ...raw,
      lyrics: { ...raw.lyrics, fetchedAt: new Date(raw.lyrics.fetchedAt) },
      video: { ...raw.video, fetchedAt: new Date(raw.video.fetchedAt) },
    });
  };
  it("AC7 insertOnly writes a new song and leaves an existing one untouched", async () => {
    const { publishSong } = await loadSongsRepo();
    const song = await golden();
    expect(await publishSong(song, { insertOnly: true })).toEqual({ written: true });
    const changed = { ...song, title: "Changed", offsetMs: 900 };
    expect(await publishSong(changed, { insertOnly: true })).toEqual({ written: false });
    expect(await songDoc()).toMatchObject({ title: song.title, offsetMs: 0 });
  });
  it("AC7 the default publishSong still overwrites the fields and keeps the learner's offset (as before)", async () => {
    const { publishSong } = await loadSongsRepo();
    const song = await golden();
    await publishSong(song);
    await (
      await getDb()
    )
      .collection("songs")
      .updateOne({ _id: VIDEO as never }, { $set: { offsetMs: 700 } });
    await publishSong({ ...song, title: "Changed", offsetMs: 0 });
    expect(await songDoc()).toMatchObject({ title: "Changed", offsetMs: 700 });
  });
});

describe("S-035 AC8 free tier only", () => {
  it("AC8 every Gemini request goes to the one allowed endpoint of the default model", async () => {
    await add();
    await add({ lrclibId: LORD_LRCLIB_ID }, SECOND_URL);
    expect(fake.geminiCalls.length).toBeGreaterThan(0);
    for (const call of fake.geminiCalls) expect(call.url).toMatch(MODEL_URL);
  });
  it("AC8 a model outside the allow-list is never requested", async () => {
    vi.stubEnv("GEMINI_MODEL", "gemini-9-ultra-paid");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await add();
    expect(fake.geminiCalls.length).toBeGreaterThan(0);
    for (const call of fake.geminiCalls) expect(call.url).toMatch(MODEL_URL);
  });
  it("AC8 the daily cap stops the calls: refused with a reason and zero requests until the next Pacific day", async () => {
    vi.stubEnv("GEMINI_DAILY_CALL_CAP", "2");
    install((c) => brokenReconstruction(c.units)); // a failing song uses its first call and its re-ask
    await add();
    expect(fake.geminiCalls).toHaveLength(2);

    await add({ lrclibId: LORD_LRCLIB_ID }, SECOND_URL);
    expect(fake.geminiCalls).toHaveLength(2);
    expect(await status(VIDEO_2)).toMatchObject({
      status: "pendingTranslation",
      reason: "translatorDailyCapReached",
      retryAfter: NEXT_PACIFIC_MIDNIGHT.toISOString(),
    });
    const same = await postTranslation(VIDEO);
    expect(same.status).toBe(200);
    expect(await same.json()).toMatchObject({ reason: "translatorDailyCapReached" });
    expect(fake.geminiCalls).toHaveLength(2);

    vi.setSystemTime(new Date(NEXT_PACIFIC_MIDNIGHT.getTime() + 60_000));
    install((c) => geminiValid(c.units));
    expect((await postTranslation(VIDEO)).status).toBe(202);
    await drain();
    expect(fake.geminiCalls).toHaveLength(1);
    expect(await status()).toMatchObject({ status: "published" });
  });
  it("AC8 a cap hit in the middle of a song is not a global quota wait: later songs read the cap, and raising it the same day works", async () => {
    vi.stubEnv("GEMINI_DAILY_CALL_CAP", "1");
    install((c) => brokenReconstruction(c.units)); // first call is invalid; the re-ask is refused
    await add();
    expect(fake.geminiCalls).toHaveLength(1);

    await add({ lrclibId: LORD_LRCLIB_ID }, SECOND_URL);
    expect(fake.geminiCalls).toHaveLength(1);
    expect(await status(VIDEO_2)).toMatchObject({
      status: "pendingTranslation",
      reason: "translatorDailyCapReached",
      retryAfter: NEXT_PACIFIC_MIDNIGHT.toISOString(),
    });
    const same = await postTranslation(VIDEO_2);
    expect(await same.json()).toMatchObject({ reason: "translatorDailyCapReached" });

    // The owner raises the cap the same Pacific day: it takes effect at once.
    vi.stubEnv("GEMINI_DAILY_CALL_CAP", "5");
    install((c) => geminiValid(c.units));
    expect((await postTranslation(VIDEO_2)).status).toBe(202);
    await drain();
    expect(fake.geminiCalls).toHaveLength(1);
    expect(await status(VIDEO_2)).toMatchObject({ status: "published" });
  });
});

describe("S-035 an attempt whose pending source disappeared", () => {
  it("is finished (never left running) with its own log line instead of 'published'", async () => {
    vi.stubEnv("GEMINI_API_KEY", undefined);
    await add(); // waits, nothing attempted
    vi.stubEnv("GEMINI_API_KEY", DUMMY_KEY);
    expect((await postTranslation()).status).toBe(202); // claimed; the work is queued
    await (
      await getDb()
    )
      .collection("song_ingestions")
      .updateOne({ _id: VIDEO as never }, { $unset: { source: "" } });

    const logs = await captureLogs(async () => {
      await drain();
    });
    expect(fake.geminiCalls).toHaveLength(0);
    expect(await songCount()).toBe(0);
    expect((await record()).translation).toMatchObject({
      state: "failed",
      reason: "translationInterrupted",
    });
    expect(logs).toContain("stopped, the song was published or removed meanwhile"); // S-039 AC3
    expect(logs).not.toMatch(/attempt \d+: published/);
  });
});
