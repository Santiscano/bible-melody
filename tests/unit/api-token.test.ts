import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isAuthorized } from "@/server/auth/api-token";
import { TOKEN, WRONG_TOKEN } from "../helpers/songs-api";

const req = (headers: Record<string, string> = {}, query = "") =>
  new Request(`http://localhost:3000/api/songs${query}`, { headers });
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

let saved: string | undefined;
beforeEach(() => {
  saved = process.env.SONGS_API_TOKEN;
  process.env.SONGS_API_TOKEN = TOKEN;
});
afterEach(() => {
  if (saved === undefined) delete process.env.SONGS_API_TOKEN;
  else process.env.SONGS_API_TOKEN = saved;
  vi.restoreAllMocks();
});

describe("S-034 AC4 the API token", () => {
  it("AC4 accepts the configured token in the Authorization header", async () => {
    expect(await isAuthorized(req(bearer(TOKEN)))).toBe(true);
  });
  it.each([
    ["no header", {}],
    ["a wrong token", bearer(WRONG_TOKEN)],
    ["a token of another length (no throw)", bearer("short")],
    ["another scheme", { authorization: `Basic ${TOKEN}` }],
    ["the token without a scheme", { authorization: TOKEN }],
    ["an empty bearer", { authorization: "Bearer " }],
  ])("AC4 refuses %s", async (_name, headers) => {
    expect(await isAuthorized(req(headers))).toBe(false);
  });
  it("AC4 refuses a token sent in the query string (A6)", async () => {
    expect(await isAuthorized(req({}, `?token=${TOKEN}`))).toBe(false);
  });
  it("AC4 accepts a token of exactly 32 characters", async () => {
    const t = "a".repeat(32);
    process.env.SONGS_API_TOKEN = t;
    expect(await isAuthorized(req(bearer(t)))).toBe(true);
  });
  it.each([
    ["unset", undefined],
    ["empty", ""],
    ["31 characters", "a".repeat(31)],
  ])("AC4 fails closed when the server token is %s", async (_name, value) => {
    if (value === undefined) delete process.env.SONGS_API_TOKEN;
    else process.env.SONGS_API_TOKEN = value;
    expect(await isAuthorized(req(bearer(value ?? "")))).toBe(false);
    expect(await isAuthorized(req(bearer(TOKEN)))).toBe(false);
  });
  it("AC12 never writes the token value to the log, even when it is misconfigured", async () => {
    const spies = (["log", "info", "warn", "error"] as const).map((l) =>
      vi.spyOn(console, l).mockImplementation(() => {}),
    );
    process.env.SONGS_API_TOKEN = "too-short-secret";
    await isAuthorized(req(bearer("too-short-secret")));
    await isAuthorized(req(bearer(WRONG_TOKEN)));
    const written = spies
      .flatMap((s) => s.mock.calls)
      .flat()
      .join(" ");
    expect(written).not.toContain("too-short-secret");
    expect(written).not.toContain(WRONG_TOKEN);
  });
});
