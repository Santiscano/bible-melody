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

describe("S-034 AC12 the API token is never in git", () => {
  it("AC12 .env.example names SONGS_API_TOKEN with no value", () => {
    const lines = readFileSync(".env.example", "utf8").split(/\r?\n/);
    expect(lines).toContain("SONGS_API_TOKEN=");
  });
});
