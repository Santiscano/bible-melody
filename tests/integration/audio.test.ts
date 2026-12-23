import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/audio/[file]/route";
import { newToken, signInAs } from "../helpers/auth";
import { setupTestDb } from "../helpers/db";

// S-018 AC6: the audio route needs a session. The route reads the `Cookie` header of the request.
setupTestDb();
let cookie: string;
beforeEach(async () => {
  cookie = (await signInAs("user", { putInJar: false })).cookie;
});

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "audio-"));
  await writeFile(join(dir, "a.mp3"), "0123456789");
  await writeFile(join(dir, "secret.txt"), "no");
  await writeFile(join(dir, "empty.mp3"), "");
  await writeFile(join(dir, "BSB_43_Jhn_003_D.mp3"), "0123456789");
  await mkdir(join(dir, "dir.mp3"));
  process.env.AUDIO_DIR = dir;
});
afterAll(() => rm(dir, { recursive: true }));

const get = (file: string, range?: string, withCookie: string | null = cookie) =>
  GET(
    new Request("http://localhost/x", {
      headers: {
        ...(range ? { Range: range } : {}),
        ...(withCookie ? { cookie: withCookie } : {}),
      },
    }),
    { params: Promise.resolve({ file }) },
  );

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
  it.each(["secret.txt", "../a.mp3", "..\\a.mp3", "%2e%2e/a.mp3"])(
    "answers 404 for %s",
    async (file) => {
      expect((await get(file)).status).toBe(404);
    },
  );
});

const REMOTE = "https://openbible.com/audio/david/";
const noLocation = (res: Response) => expect(res.headers.get("location")).toBeNull();

describe("S-024 remote fallback", () => {
  it("AC1 serves the whole local file from disk, with no redirect", async () => {
    const res = await get("BSB_43_Jhn_003_D.mp3");
    expect(res.status).toBe(200);
    noLocation(res);
    expect(res.headers.get("cache-control")).toBe("private, max-age=3600");
    expect(await res.text()).toBe("0123456789");
  });
  it("AC1 serves the requested bytes of the local file, with no redirect", async () => {
    const res = await get("BSB_43_Jhn_003_D.mp3", "bytes=2-4");
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 2-4/10");
    noLocation(res);
    expect(res.headers.get("cache-control")).toBe("private, max-age=3600");
    expect(await res.text()).toBe("234");
  });
  it("AC2 redirects a missing local file to the original recording", async () => {
    const res = await get("BSB_43_Jhn_004_D.mp3");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(`${REMOTE}BSB_43_Jhn_004_D.mp3`);
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600");
    expect(await res.text()).toBe("");
  });
  it("AC2 redirects a Range request for a missing file instead of answering 206 or 416", async () => {
    const res = await get("BSB_43_Jhn_004_D.mp3", "bytes=100-");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(`${REMOTE}BSB_43_Jhn_004_D.mp3`);
  });
  it.each(["empty.mp3", "dir.mp3"])(
    "AC2 redirects %s (empty or not a regular file) instead of serving it",
    async (file) => {
      const res = await get(file);
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toBe(`${REMOTE}${file}`);
    },
  );
  it.each([
    "../x.mp3",
    "a.mp3.evil",
    "%2f",
    "%2fx.mp3",
    "http://evil.com/x.mp3",
    "//evil.com/x.mp3",
    "x.wav",
    "secret.txt",
    "a.MP3",
    ".mp3",
    "a b.mp3",
    "",
  ])("AC4 answers 404 without a redirect for %j", async (file) => {
    const res = await get(file);
    expect(res.status).toBe(404);
    noLocation(res);
  });
  it("AC4 always points at the declared provider, whatever the request says", async () => {
    const req = new Request("http://evil.example/x?next=http://evil.com", {
      headers: { Host: "evil.example", "X-Forwarded-Host": "evil.example", cookie },
    });
    const res = await GET(req, { params: Promise.resolve({ file: "BSB_43_Jhn_005_D.mp3" }) });
    expect(res.headers.get("location")).toBe(`${REMOTE}BSB_43_Jhn_005_D.mp3`);
  });
  it("AC5 redirects an unknown chapter without asking the provider", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const res = await get("BSB_43_Jhn_999_D.mp3");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(`${REMOTE}BSB_43_Jhn_999_D.mp3`);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

describe("S-018 AC6 chapter audio needs a session", () => {
  it("AC6 with a session the whole file still plays", async () => {
    const res = await get("a.mp3");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("0123456789");
  });
  it("AC6 with a session a seek (range request) is still a 206 with the same bytes", async () => {
    const res = await get("a.mp3", "bytes=2-4");
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 2-4/10");
    expect(await res.text()).toBe("234");
  });
  it("AC6 AC5 without a session it is 401 JSON: no bytes, no redirect", async () => {
    const res = await get("a.mp3", "bytes=2-4", null);
    expect(res.status).toBe(401);
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("content-range")).toBeNull();
    expect(await res.json()).toEqual({ error: "unauthorized" });
  });
  it("AC5 a missing local file does not redirect to openbible.com without a session", async () => {
    const res = await get("BSB_43_Jhn_004_D.mp3", undefined, null);
    expect(res.status).toBe(401);
    expect(res.headers.get("location")).toBeNull();
  });
  it("AC5 the check comes before the file name check: even an invalid name is 401, not 404", async () => {
    expect((await get("secret.txt", undefined, null)).status).toBe(401);
    expect((await get("../a.mp3", undefined, null)).status).toBe(401);
  });
  it.each([
    ["an unknown token", () => `bm_session=${newToken()}`],
    ["a malformed cookie", () => "bm_session=not-a-token"],
    ["another cookie name", () => `other=${cookie.split("=")[1]}`],
  ])("AC5 %s is 401", async (_n, make) => {
    expect((await get("a.mp3", undefined, make())).status).toBe(401);
  });
  it("AC5 a session whose user was deleted is 401 (AC15)", async () => {
    const { getDb } = await import("@/server/db/client");
    await (await getDb()).collection("users").deleteMany({});
    expect((await get("a.mp3")).status).toBe(401);
  });
});
