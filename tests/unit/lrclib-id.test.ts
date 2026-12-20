// S-038 AC4: the form takes an LRCLIB id or an `lrclib.net/api/get/<id>` link, parsed locally.
import { describe, expect, it } from "vitest";
import { parseLrclibId } from "@/lib/lrclib";

describe("S-038 AC4 parseLrclibId", () => {
  it.each([
    ["9001", 9001],
    ["  9001  ", 9001],
    ["1", 1],
    ["2147483647", 2147483647],
    ["https://lrclib.net/api/get/123", 123],
    ["https://www.lrclib.net/api/get/123", 123],
    ["  https://lrclib.net/api/get/9001  ", 9001],
    ["https://lrclib.net/api/get/9001?x=1", 9001],
  ])("AC4 %j -> %i", (text, id) => {
    expect(parseLrclibId(text)).toBe(id);
  });

  it.each([
    "",
    "   ",
    "0",
    "-3",
    "12.5",
    "1e3",
    "abc",
    "123abc",
    "٣٣",
    "99999999999999999999",
    "2147483649",
    "http://lrclib.net/api/get/123",
    "https://evil.com/api/get/123",
    "https://lrclib.net.evil.com/api/get/123",
    "https://evil.com/lrclib.net/api/get/123",
    "https://user@evil.com/api/get/123",
    "https://lrclib.net/api/get/123/extra",
    "https://lrclib.net/api/get/12a",
    "https://lrclib.net/api/get/",
    "https://lrclib.net/api/get/0",
    "https://lrclib.net/api/search?q=123",
    "https://lrclib.net/123",
    "lrclib.net/api/get/123",
    "javascript:alert(1)",
  ])("AC4 %j is not an LRCLIB id", (text) => {
    expect(parseLrclibId(text)).toBeNull();
  });

  it("AC4 never fetches anything (pure parsing)", () => {
    const calls: unknown[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = ((...args: unknown[]) => {
      calls.push(args);
      throw new Error("no network in parseLrclibId");
    }) as typeof fetch;
    try {
      parseLrclibId("https://lrclib.net/api/get/123");
    } finally {
      globalThis.fetch = original;
    }
    expect(calls).toHaveLength(0);
  });
});
