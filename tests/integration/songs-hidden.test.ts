import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/songs/route";
import { getDb } from "@/server/db/client";
import { listSongs, findSong, publishSong } from "@/server/repositories/songs";
import { song } from "../helpers/fixtures";
import { setupTestDb } from "../helpers/db";
import {
  TOKEN,
  VIDEO,
  VIDEO_2,
  addBody,
  drain,
  fakeFetch,
  postRequest,
  reply,
} from "../helpers/songs-api";

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (await import("../helpers/songs-api")).after,
}));

setupTestDb();

beforeEach(() => {
  process.env.SONGS_API_TOKEN = TOKEN;
});
afterEach(async () => {
  await drain();
  vi.unstubAllGlobals();
});

describe("S-034 AC9 not visible until published", () => {
  it("AC9 pending and failed songs are not listed and have no page; published ones are unchanged", async () => {
    await publishSong(song);
    const before = await listSongs();

    // VIDEO ends pendingTranslation, VIDEO_2 ends failed
    vi.stubGlobal("fetch", fakeFetch().fetch);
    expect((await POST(postRequest(addBody()))).status).toBe(202);
    await drain();
    vi.stubGlobal("fetch", fakeFetch({ lrclib: () => reply({}, 404) }).fetch);
    expect(
      (await POST(postRequest({ youtubeUrl: `https://youtu.be/${VIDEO_2}`, lrclibId: 5 }))).status,
    ).toBe(202);
    await drain();

    const records = await (await getDb()).collection("song_ingestions").find().toArray();
    expect(records.map((r) => r.status).sort()).toEqual(["failed", "pendingTranslation"]);

    expect(await listSongs()).toEqual(before);
    expect((await listSongs()).map((s) => s._id)).toEqual([song._id]);
    expect(await findSong(VIDEO)).toBeNull();
    expect(await findSong(VIDEO_2)).toBeNull();
    expect(await findSong(song._id)).not.toBeNull();
    expect(await (await getDb()).collection("songs").countDocuments()).toBe(1);
  });
});
