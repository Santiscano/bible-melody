import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/songs/route";
import { getDb } from "@/server/db/client";
import { ingestSongToFile } from "../../scripts/content/lib/songs";
import { setupTestDb } from "../helpers/db";
import {
  GOLDEN_FETCHED_AT,
  LRCLIB_ID,
  TOKEN,
  VIDEO,
  VIDEO_URL,
  addBody,
  drain,
  fakeFetch,
  golden,
  postRequest,
} from "../helpers/songs-api";

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (await import("../helpers/songs-api")).after,
}));

setupTestDb();

let dir: string;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(GOLDEN_FETCHED_AT);
  process.env.SONGS_API_TOKEN = TOKEN;
  dir = await mkdtemp(join(tmpdir(), "song-parity-"));
});
afterEach(async () => {
  await drain();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await rm(dir, { recursive: true, force: true });
});

const roundTrip = (v: unknown) => JSON.parse(JSON.stringify(v));

describe("S-034 AC11 same behavior from scripts and API", () => {
  it("AC11 the script path still writes exactly the golden source.json captured before the refactor", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const f = fakeFetch();
    await ingestSongToFile(VIDEO_URL, String(LRCLIB_ID), { dir, fetch: f.fetch });
    const written = JSON.parse(await readFile(join(dir, VIDEO, "source.json"), "utf8"));
    expect(written).toEqual(golden);
  });
  it("AC11 song-ingest prints the same two summary lines as before", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await ingestSongToFile(VIDEO_URL, String(LRCLIB_ID), { dir, fetch: fakeFetch().fetch });
    const calls = log.mock.calls.map((c) => c.join(" "));
    expect(calls).toHaveLength(2);
    expect(calls[0]).toBe(`Saved ${dir}/${VIDEO}/source.json`);
    const expected = golden as {
      lrclib: { artistName: string; trackName: string };
      lines: unknown[];
    };
    expect(calls[1]).toBe(
      `${expected.lrclib.artistName} - ${expected.lrclib.trackName}: ${expected.lines.length} lines (${VIDEO})`,
    );
  });
  it("AC11 the API stores the same lines, times, title and provenance as the golden", async () => {
    vi.stubGlobal("fetch", fakeFetch().fetch);
    expect((await POST(postRequest(addBody()))).status).toBe(202);
    await drain();
    const saved = await (
      await getDb()
    )
      .collection("song_ingestions")
      .findOne({ _id: VIDEO as never });
    expect(roundTrip(saved!.source)).toEqual(golden);
  });
  it("AC11 script and API outputs are equal to each other", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    await ingestSongToFile(VIDEO_URL, String(LRCLIB_ID), { dir, fetch: fakeFetch().fetch });
    const script = JSON.parse(await readFile(join(dir, VIDEO, "source.json"), "utf8"));
    vi.stubGlobal("fetch", fakeFetch().fetch);
    await POST(postRequest(addBody()));
    await drain();
    const saved = await (
      await getDb()
    )
      .collection("song_ingestions")
      .findOne({ _id: VIDEO as never });
    expect(roundTrip(saved!.source)).toEqual(script);
  });
});
