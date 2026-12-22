// S-018 AC8: ADR-0014 replaces the ADR-0013 env flag with the admin role. The role logic itself is
// proved in tests/integration/auth-session.test.ts (AC7, AC15) and songs-browser.test.ts (AC7, AC8).
// This file replaces the S-038 AC10 flag tests (`isSongsAddEnabled`), which no longer describe the app.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("S-018 AC8 the gate decides by role, not by environment", () => {
  it("AC8 exports getSongsAddAccess and no longer exports the flag check", async () => {
    const gate = await import("@/server/auth/songs-add-gate");
    expect(typeof gate.getSongsAddAccess).toBe("function");
    expect(gate).not.toHaveProperty("isSongsAddEnabled");
  });
  it("AC8 the gate source does not read SONGS_ADD_FROM_BROWSER or process.env", () => {
    const text = readFileSync("src/server/auth/songs-add-gate.ts", "utf8");
    expect(text).not.toContain("SONGS_ADD_FROM_BROWSER");
    expect(text).not.toMatch(/process\.env/);
  });
  it("AC8 ADR-0013 is marked superseded by ADR-0014", () => {
    const adr = readFileSync("docs/adr/0013-songs-add-page-access-gate.md", "utf8");
    expect(adr).toMatch(/Status:\*{0,2}\s*Superseded by ADR-0014/i);
  });
});
