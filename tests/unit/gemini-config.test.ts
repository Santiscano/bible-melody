// S-035 T1 (AC5, AC8): reading the environment. The key is the kill switch.
import { afterEach, describe, expect, it, vi } from "vitest";
import { DUMMY_KEY, loadAuto } from "../helpers/gemini-fake";

afterEach(() => vi.restoreAllMocks());

// Licensing option B: the owner opts in explicitly, only after recording the licensing decision.
const OPT_IN = { GEMINI_LYRICS_OPT_IN: "yes" };

describe("S-035 AC5 no key, no automatic attempt", () => {
  it.each([
    ["unset", {}],
    ["empty", { GEMINI_API_KEY: "" }],
    ["blank", { GEMINI_API_KEY: "   " }],
    ["a cap of 0", { ...OPT_IN, GEMINI_API_KEY: DUMMY_KEY, GEMINI_DAILY_CALL_CAP: "0" }],
  ])("AC5 geminiConfig is null when the key is %s", async (_n, env) => {
    expect((await loadAuto()).geminiConfig(env)).toBeNull();
  });
});

describe("S-035 licensing option B: explicit opt-in", () => {
  it.each([
    ["missing", {}],
    ["empty", { GEMINI_LYRICS_OPT_IN: "" }],
    ["no", { GEMINI_LYRICS_OPT_IN: "no" }],
    ["YES (case-sensitive)", { GEMINI_LYRICS_OPT_IN: "YES" }],
    ["true", { GEMINI_LYRICS_OPT_IN: "true" }],
    ["yes with spaces", { GEMINI_LYRICS_OPT_IN: " yes " }],
  ])("a key with the opt-in %s leaves geminiConfig null", async (_n, optIn) => {
    expect((await loadAuto()).geminiConfig({ GEMINI_API_KEY: DUMMY_KEY, ...optIn })).toBeNull();
  });
  it("a key with GEMINI_LYRICS_OPT_IN=yes enables it", async () => {
    expect(
      (await loadAuto()).geminiConfig({ GEMINI_API_KEY: DUMMY_KEY, GEMINI_LYRICS_OPT_IN: "yes" }),
    ).not.toBeNull();
  });
});

describe("S-035 AC8 defaults and allow-list", () => {
  it("AC8 defaults: model gemini-3.8-flash and a cap of 20 calls per day", async () => {
    expect((await loadAuto()).geminiConfig({ ...OPT_IN, GEMINI_API_KEY: DUMMY_KEY })).toEqual({
      apiKey: DUMMY_KEY,
      model: "gemini-3.8-flash",
      cap: 20,
    });
  });
  it("AC8 accepts the other allow-listed model and an explicit cap", async () => {
    expect(
      (await loadAuto()).geminiConfig({
        ...OPT_IN,
        GEMINI_API_KEY: DUMMY_KEY,
        GEMINI_MODEL: "gemini-3.5-flash-lite",
        GEMINI_DAILY_CALL_CAP: "5",
      }),
    ).toMatchObject({ model: "gemini-3.5-flash-lite", cap: 5 });
  });
  it("AC8 a model outside the allow-list falls back to the default and warns without printing it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const config = (await loadAuto()).geminiConfig({
      ...OPT_IN,
      GEMINI_API_KEY: DUMMY_KEY,
      GEMINI_MODEL: "gemini-9-ultra-paid",
    });
    expect(config?.model).toBe("gemini-3.8-flash");
    const printed = warn.mock.calls.flat().join(" ");
    expect(printed).not.toContain("gemini-9-ultra-paid");
    expect(printed).not.toContain(DUMMY_KEY);
  });
  it.each(["abc", "-3", "1.5"])("AC8 an invalid cap %j falls back to 20", async (cap) => {
    expect(
      (await loadAuto()).geminiConfig({
        ...OPT_IN,
        GEMINI_API_KEY: DUMMY_KEY,
        GEMINI_DAILY_CALL_CAP: cap,
      })?.cap,
    ).toBe(20);
  });
});
