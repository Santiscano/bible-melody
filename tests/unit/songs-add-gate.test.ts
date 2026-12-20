// S-038 AC10: the access rule of the "add a song" page and its Server Actions (ADR-0013).
import { afterEach, describe, expect, it, vi } from "vitest";
import { isSongsAddEnabled } from "@/server/auth/songs-add-gate";

afterEach(() => vi.unstubAllEnvs());

describe("S-038 AC10 the add-from-browser gate", () => {
  it("AC10 is on only for the exact value `yes`", () => {
    expect(isSongsAddEnabled({ SONGS_ADD_FROM_BROWSER: "yes" })).toBe(true);
  });
  it.each([undefined, "", "no", "Yes", "YES", "true", "1", " yes", "yes ", "yes\n", "on"])(
    "AC10 is off for %j (fails closed)",
    (value) => {
      expect(isSongsAddEnabled({ SONGS_ADD_FROM_BROWSER: value })).toBe(false);
    },
  );
  it("AC10 is off when the variable is absent", () => {
    expect(isSongsAddEnabled({})).toBe(false);
  });
  it("AC10 reads process.env at call time by default", () => {
    vi.stubEnv("SONGS_ADD_FROM_BROWSER", "yes");
    expect(isSongsAddEnabled()).toBe(true);
    vi.stubEnv("SONGS_ADD_FROM_BROWSER", "no");
    expect(isSongsAddEnabled()).toBe(false);
    vi.stubEnv("SONGS_ADD_FROM_BROWSER", undefined);
    expect(isSongsAddEnabled()).toBe(false);
  });
  it("AC10 a Gemini or token variable never turns it on", () => {
    expect(
      isSongsAddEnabled({ SONGS_API_TOKEN: "x".repeat(40), GEMINI_LYRICS_OPT_IN: "yes" }),
    ).toBe(false);
  });
});
