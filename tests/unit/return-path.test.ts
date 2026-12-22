// S-018 AC9: only a same-origin relative path is honored after login.
import { describe, expect, it } from "vitest";

const load = () => import("@/lib/return-path");

describe("S-018 AC9 safe return path", () => {
  it.each([
    ["/songs/new", "/songs/new"],
    ["/read/TEST/JHN.1", "/read/TEST/JHN.1"],
    ["/review?x=1", "/review?x=1"],
    ["/", "/"],
  ])("AC9 keeps the same-origin path %j", async (raw, expected) => {
    const { safeReturnPath } = await load();
    expect(safeReturnPath(raw)).toBe(expected);
  });

  it.each([
    "https://evil.com",
    "http://evil.com/x",
    "//evil.com",
    "///evil.com",
    "/\\evil.com",
    "\\evil.com",
    "/%5Cevil.com",
    "%2F%2Fevil.com",
    "%2f%2fevil.com",
    "/%2F/evil.com",
    "javascript:alert(1)",
    "data:text/html,x",
    "evil.com",
    "",
    "/login",
    "/login?next=/",
    "/\tevil.com",
    "/\nevil.com",
    "/%0d%0aSet-Cookie:x=1",
    "/%",
    "/ok\u0000",
  ])("AC9 sends %j to the dashboard home", async (raw) => {
    const { safeReturnPath } = await load();
    expect(safeReturnPath(raw)).toBe("/");
  });

  it.each([undefined, null, 42, {}, ["/songs/new"]])(
    "AC9 a non-string value (%j) goes home",
    async (raw) => {
      const { safeReturnPath } = await load();
      expect(safeReturnPath(raw)).toBe("/");
    },
  );

  it("AC9 the result is never an absolute URL and never starts with two slashes", async () => {
    const { safeReturnPath } = await load();
    for (const raw of ["/a//b", "/a/../../x", "//a", "/%2e%2e/%2e%2e/x"]) {
      const out = safeReturnPath(raw);
      expect(out.startsWith("/")).toBe(true);
      expect(out.startsWith("//")).toBe(false);
      expect(new URL(out, "http://app.test").origin).toBe("http://app.test");
    }
  });
});
