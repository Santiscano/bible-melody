import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("S-024 AC6 no audio in the repository", () => {
  it("AC6 keeps .data/ gitignored", () => {
    const lines = readFileSync(".gitignore", "utf8").split(/\r?\n/);
    expect(lines).toContain("/.data/");
  });
  it("AC6 tracks no mp3 file in git", () => {
    const tracked = execFileSync("git", ["ls-files", "*.mp3"], { encoding: "utf8" }).trim();
    expect(tracked).toBe("");
  });
});
