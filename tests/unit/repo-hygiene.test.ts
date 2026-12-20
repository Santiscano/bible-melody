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

describe("S-035 AC6 the Gemini key is never in git", () => {
  // Owner action: agents may not edit .env*, so these stay red until the owner adds the names.
  it.each(["GEMINI_API_KEY", "GEMINI_MODEL", "GEMINI_DAILY_CALL_CAP", "GEMINI_LYRICS_OPT_IN"])(
    "AC6 .env.example names %s with no value",
    (name) => {
      const lines = readFileSync(".env.example", "utf8").split(/\r?\n/);
      expect(lines).toContain(`${name}=`);
    },
  );
  it("AC6 no tracked file contains a Google API key (the dummy test key is excluded)", () => {
    const grep = (): string => {
      try {
        return execFileSync(
          "git",
          ["grep", "-lE", "AIza[0-9A-Za-z_-]{30,}", "--", ".", ":!tests/helpers/gemini-fake.ts"],
          { encoding: "utf8" },
        );
      } catch {
        return ""; // git grep exits 1 when nothing matches
      }
    };
    expect(grep().trim()).toBe("");
  });
});

describe("S-038 AC9 AC10 the browser flag is named, never valued, in git", () => {
  // Owner action (T5): agents may not edit .env*, so this stays red until the owner adds the name.
  it("AC10 .env.example names SONGS_ADD_FROM_BROWSER with no value (the page is off by default)", () => {
    const lines = readFileSync(".env.example", "utf8").split(/\r?\n/);
    expect(lines).toContain("SONGS_ADD_FROM_BROWSER=");
  });
  it("AC9 no client component or page of the add flow reads the API token or the Gemini key", () => {
    const files = [
      "src/components/songs/AddSongForm.tsx",
      "src/components/songs/SongProgressView.tsx",
      "src/components/songs/SongsAddUnavailable.tsx",
    ];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/SONGS_API_TOKEN|GEMINI_|process\.env/);
    }
  });
});
