import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/audio/[file]/route";

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "audio-"));
  await writeFile(join(dir, "a.mp3"), "0123456789");
  await writeFile(join(dir, "secret.txt"), "no");
  await writeFile(join(dir, "empty.mp3"), "");
  process.env.AUDIO_DIR = dir;
});
afterAll(() => rm(dir, { recursive: true }));

const get = (file: string, range?: string) =>
  GET(new Request("http://localhost/x", { headers: range ? { Range: range } : {} }), {
    params: Promise.resolve({ file }),
  });

describe("S-003 AC4 audio playback", () => {
  it("serves the whole file and announces range support", async () => {
    const res = await get("a.mp3");
    expect(res.status).toBe(200);
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(await res.text()).toBe("0123456789");
  });
  it.each([
    ["bytes=2-4", "234", "bytes 2-4/10"],
    ["bytes=7-", "789", "bytes 7-9/10"],
    ["bytes=-3", "789", "bytes 7-9/10"],
    ["bytes=5-99", "56789", "bytes 5-9/10"],
  ])("answers %s with 206", async (range, body, header) => {
    const res = await get("a.mp3", range);
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(header);
    expect(await res.text()).toBe(body);
  });
  it("answers 416 when the range starts after the end", async () => {
    const res = await get("a.mp3", "bytes=50-60");
    expect(res.status).toBe(416);
    expect(res.headers.get("content-range")).toBe("bytes */10");
  });
  it.each(["missing.mp3", "empty.mp3", "secret.txt", "../a.mp3", "..\\a.mp3", "%2e%2e/a.mp3"])(
    "answers 404 for %s",
    async (file) => {
      expect((await get(file)).status).toBe(404);
    },
  );
});
