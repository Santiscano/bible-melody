import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/songs/[id]/route";
import { POST } from "@/app/api/songs/route";
import { getDb } from "@/server/db/client";
import { markIngestionPublished } from "@/server/repositories/song-ingestions";
import { findSong } from "@/server/repositories/songs";
import { buildSong, publishSongFiles, pullSong } from "../../scripts/content/lib/songs";
import { setupTestDb } from "../helpers/db";
import { LICENSE, SITE } from "../helpers/paste";
import {
  LYRICS,
  SPANISH,
  TOKEN,
  VIDEO,
  addBody,
  drain,
  fakeFetch,
  getRequest,
  idContext,
  postRequest,
} from "../helpers/songs-api";

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (await import("../helpers/songs-api")).after,
}));

setupTestDb();

let dir: string;
beforeEach(async () => {
  process.env.SONGS_API_TOKEN = TOKEN;
  dir = await mkdtemp(join(tmpdir(), "song-publish-"));
  vi.stubGlobal("fetch", fakeFetch().fetch);
});
afterEach(async () => {
  await drain();
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true, force: true });
});

const record = async () =>
  (await (await getDb()).collection("song_ingestions").findOne({ _id: VIDEO as never }))!;
const statusOf = async () =>
  ((await (await GET(getRequest(VIDEO), idContext(VIDEO))).json()) as { status: string }).status;

/** An API-added song, pulled to files in the temp directory. */
async function pending(extra: Record<string, unknown> = {}) {
  await POST(postRequest(addBody(extra)));
  await drain();
  await pullSong(VIDEO, { dir });
}
type Verse = { ref: string; textEs: string; phrasePairs: { en: string; es: string }[] };
async function writeTranslation(change: (verses: Verse[]) => Verse[] = (v) => v) {
  const source = JSON.parse(await readFile(join(dir, VIDEO, "source.json"), "utf8")) as {
    lines: { idx: number; textEn: string }[];
  };
  const verses = source.lines.map((l) => {
    const es = SPANISH.get(l.textEn)!;
    return { ref: `${VIDEO}.${l.idx}`, textEs: es, phrasePairs: [{ en: l.textEn, es }] };
  });
  await writeFile(
    join(dir, VIDEO, "translation.json"),
    JSON.stringify({
      method: "llm",
      model: "session",
      promptVersion: "v1",
      verses: change(verses),
    }),
  );
}

describe("S-034 AC10 translation in session completes the song", () => {
  it("AC10 pull writes source.json from the pending record, with the request's overrides", async () => {
    await pending({ title: "My Title", artist: "My Artist", offsetMs: 1500 });
    const source = JSON.parse(await readFile(join(dir, VIDEO, "source.json"), "utf8"));
    expect(source).toMatchObject({
      videoId: VIDEO,
      title: "My Title",
      artist: "My Artist",
      offsetMs: 1500,
    });
    expect(source.lines).toHaveLength(10);
  });
  it("AC10 pull refuses a song that is not pendingTranslation", async () => {
    await expect(pullSong("zzzZZZ99_-y", { dir })).rejects.toThrow();
  });
  it("AC10 a valid translation passes the checks, publishes, and the status becomes published", async () => {
    await pending({ title: "My Title", artist: "My Artist", offsetMs: 1500 });
    await writeTranslation();
    const built = await buildSong(VIDEO, { dir });
    expect(built.lines).toHaveLength(10);
    expect(built).toMatchObject({ title: "My Title", artist: "My Artist", offsetMs: 1500 });
    // a repeated chorus line shares one translation
    expect(built.lines[0].textEs).toBe(built.lines[3].textEs);

    await publishSongFiles(VIDEO, { dir }); // what `song-publish` runs

    expect(await statusOf()).toBe("published");
    const page = await findSong(VIDEO);
    expect(page).toMatchObject({ title: "My Title", offsetMs: 1500 });
    expect(page!.lines[0].textEs).toBe(SPANISH.get(LYRICS[0]));
    const saved = await record();
    expect(saved.status).toBe("published");
    expect(saved.source).toBeUndefined();
  });
  it("AC10 publishing twice is harmless (markIngestionPublished is idempotent)", async () => {
    await pending();
    await writeTranslation();
    await publishSongFiles(VIDEO, { dir });
    await publishSongFiles(VIDEO, { dir });
    expect(await statusOf()).toBe("published");
  });
  it("AC10 a failed or in-flight ingestion record is left alone by markIngestionPublished", async () => {
    const col = (await getDb()).collection("song_ingestions");
    const base = { lrclibId: 1, createdAt: new Date(), updatedAt: new Date(), attempt: 1 };
    await col.insertMany([
      { _id: "failedFailed1", status: "failed", reason: "lyricsNotFound", ...base },
      { _id: "ingestedIng1", status: "ingested", ...base },
    ] as never);
    await markIngestionPublished("failedFailed1");
    await markIngestionPublished("ingestedIng1");
    expect((await col.findOne({ _id: "failedFailed1" as never }))!.status).toBe("failed");
    expect((await col.findOne({ _id: "ingestedIng1" as never }))!.status).toBe("ingested");
  });
  it.each([
    ["a missing line", (v: Verse[]) => v.slice(1)],
    [
      "phrase pairs that do not rebuild the English",
      (v: Verse[]) => [
        { ...v[0], phrasePairs: [{ en: "Something else", es: v[0].textEs }] },
        ...v.slice(1),
      ],
    ],
    [
      "a Spanish line far too long for its English",
      (v: Verse[]) => [
        {
          ...v[0],
          textEs: `${v[0].textEs} ${v[0].textEs}`,
          phrasePairs: [{ en: LYRICS[0], es: `${v[0].textEs} ${v[0].textEs}` }],
        },
        ...v.slice(1),
      ],
    ],
  ])(
    "AC10 refuses %s, names the reasons, and the song stays pendingTranslation",
    async (_n, change) => {
      await pending();
      await writeTranslation(change);
      await expect(buildSong(VIDEO, { dir })).rejects.toThrow(/not publishable/i);
      expect(await statusOf()).toBe("pendingTranslation");
      expect(await (await getDb()).collection("songs").countDocuments()).toBe(0);
      expect((await record()).source).toBeDefined();
    },
  );
  it("AC10 the reasons name the line and the broken rule", async () => {
    await pending();
    await writeTranslation((v) => v.slice(1));
    await expect(buildSong(VIDEO, { dir })).rejects.toThrow(new RegExp(`${VIDEO}\\.0: missing`));
  });
  it("AC10 a file-only song (no overrides, no API) still builds as before: LRCLIB names, offset 0", async () => {
    await pending();
    // an old-style source.json: the optional fields are simply absent
    await writeTranslation();
    const built = await buildSong(VIDEO, { dir });
    expect(built).toMatchObject({
      title: "Invented Shore Song",
      artist: "Invented Artist",
      offsetMs: 0,
    });
  });
  it("AC10 a missing source folder fails loudly instead of inventing lyrics", async () => {
    await mkdir(join(dir, VIDEO), { recursive: true });
    await expect(buildSong(VIDEO, { dir })).rejects.toThrow();
  });
});

describe("S-046 AC13 the in-session translation publishes a pasted song", () => {
  const at = new Date("2026-01-15T10:00:00.000Z");
  const lines = [
    { idx: 0, startMs: 5120, endMs: 9480, textEn: LYRICS[0] },
    { idx: 1, startMs: 9480, endMs: 31_007, textEn: LYRICS[1] },
    { idx: 2, startMs: 31_007, endMs: 35_007, textEn: LYRICS[0] },
  ];
  /** The record `savePastedSong` leaves when the automatic translation did not run. */
  const waiting = () => ({
    _id: VIDEO,
    status: "pendingTranslation",
    attempt: 1,
    request: { title: "Quiet Harbor Demo", artist: "Nobody Band" },
    title: "Quiet Harbor Demo",
    artist: "Nobody Band",
    offsetMs: 0,
    lineCount: lines.length,
    source: {
      videoId: VIDEO,
      videoUrl: `https://www.youtube.com/watch?v=${VIDEO}`,
      videoTitle: "Invented Video Title",
      channelTitle: "Invented Channel",
      fetchedAt: at,
      pasted: SITE,
      lines,
    },
    startedAt: at,
    updatedAt: at,
  });

  it("AC13 pull and publish keep the tapped times, the text and the origin", async () => {
    await (await getDb()).collection("song_ingestions").insertOne(waiting() as never);
    await pullSong(VIDEO, { dir });
    const source = JSON.parse(await readFile(join(dir, VIDEO, "source.json"), "utf8"));
    expect(source).toMatchObject({ pasted: SITE, lines, offsetMs: 0 });
    expect(source).not.toHaveProperty("lrclib");

    await writeTranslation();
    await publishSongFiles(VIDEO, { dir });

    const published = await (await getDb()).collection("songs").findOne({ _id: VIDEO as never });
    expect(published).toMatchObject({
      title: "Quiet Harbor Demo",
      artist: "Nobody Band",
      offsetMs: 0,
    });
    expect(
      published!.lines.map((l: (typeof lines)[number]) => ({
        idx: l.idx,
        startMs: l.startMs,
        endMs: l.endMs,
        textEn: l.textEn,
      })),
    ).toEqual(lines);
    expect(published!.lyrics).toEqual({
      source: "pasted",
      origin: SITE,
      fetchedAt: at,
      license: LICENSE,
    });
    expect(await statusOf()).toBe("published");
    expect((await record()).source).toBeUndefined();
  });
});
