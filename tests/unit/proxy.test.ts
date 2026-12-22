// S-018 AC4 (optimistic layer): `src/proxy.ts` checks the cookie SHAPE only, never the database.
// The authoritative check is in every page, handler and action (tests/integration/auth-coverage).
import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";

const load = () => import("@/proxy");
const VALID = "A".repeat(43); // 43 base64url characters
const ORIGIN = "http://localhost:3000";

const req = (
  path: string,
  init: { method?: string; cookie?: string; headers?: Record<string, string> } = {},
) =>
  new NextRequest(`${ORIGIN}${path}`, {
    method: init.method ?? "GET",
    headers: { ...(init.cookie ? { cookie: init.cookie } : {}), ...init.headers },
  });
const passes = (res: Response | undefined | void) => res?.headers.get("x-middleware-next") === "1";
const run = async (path: string, init?: Parameters<typeof req>[1]) => {
  const { proxy } = await load();
  return (await proxy(req(path, init))) as Response;
};

describe("S-018 AC4 proxy: pages without a cookie go to login", () => {
  it.each([
    "/",
    "/review",
    "/songs/new",
    "/songs/AAAAAAAAAAA",
    "/bible/TEST/JHN",
    "/read/TEST/JHN.1",
  ])("AC4 %s redirects (307) to /login?next=<path>", async (path) => {
    const res = await run(path);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/login?next=${encodeURIComponent(path)}`);
  });
  it("AC4 keeps the query string in the encoded return path", async () => {
    const res = await run("/songs/new?v=abcDEF12_-x");
    expect(res.headers.get("location")).toBe(
      `${ORIGIN}/login?next=${encodeURIComponent("/songs/new?v=abcDEF12_-x")}`,
    );
  });
  it("AC4 /login is the only page reachable without a session", async () => {
    expect(passes(await run("/login"))).toBe(true);
  });
  it("AC4 a malformed session cookie counts as no cookie", async () => {
    for (const bad of [
      "bm_session=",
      "bm_session=short",
      `bm_session=${"A".repeat(42)}`,
      `bm_session=${"A".repeat(44)}`,
      `bm_session=${"A".repeat(42)}+`,
      `bm_session=${"A".repeat(42)}.`,
      `other=${VALID}`,
    ]) {
      const res = await run("/review", { cookie: bad });
      expect(res.status, bad).toBe(307);
    }
  });
  it("AC4 a well-formed cookie passes (the page checks the database itself)", async () => {
    expect(passes(await run("/review", { cookie: `bm_session=${VALID}` }))).toBe(true);
  });
  it("AC4 a GET that merely carries a Next-Action header is still redirected", async () => {
    const res = await run("/review", { headers: { "next-action": "abc" } });
    expect(res.status).toBe(307);
  });
});

describe("S-018 AC5 proxy: API paths", () => {
  it("AC5 /api/audio/<file> without a cookie is 401 JSON, never a redirect", async () => {
    const res = await run("/api/audio/fixture.mp3");
    expect(res.status).toBe(401);
    expect(res.headers.get("location")).toBeNull();
    expect(await res.json()).toEqual({ error: "unauthorized" });
  });
  it.each(["/api/songs", "/api/songs/abcDEF12_-x", "/api/songs/abcDEF12_-x/translation"])(
    "AC5 %s passes: the handler checks its own bearer token",
    async (path) => {
      expect(passes(await run(path, { method: "POST" }))).toBe(true);
    },
  );
  it("AC5 a Server Action POST (Next-Action header) passes: the action checks itself", async () => {
    const res = await run("/review", { method: "POST", headers: { "next-action": "abc" } });
    expect(passes(res)).toBe(true);
  });
  it("AC5 a POST without the Next-Action header is not let through", async () => {
    const res = await run("/review", { method: "POST" });
    expect(res.status).toBe(307);
  });
});

describe("S-018 AC4 proxy matcher", () => {
  const matches = async (url: string) => {
    const { config } = await load();
    return unstable_doesMiddlewareMatch({ config, nextConfig: {}, url });
  };
  it.each(["/", "/login", "/review", "/api/audio/fixture.mp3", "/songs/new"])(
    "AC4 runs on %s",
    async (url) => expect(await matches(url)).toBe(true),
  );
  it.each(["/_next/static/chunk.js", "/_next/image", "/favicon.ico"])("AC4 skips %s", async (url) =>
    expect(await matches(url)).toBe(false),
  );
});
