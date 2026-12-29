import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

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

describe("S-038 AC9 the add flow never reads secrets in the client", () => {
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

const tracked = (pattern: string, ...paths: string[]): string[] => {
  try {
    return execFileSync("git", ["grep", "-l", pattern, "--", ...paths], { encoding: "utf8" })
      .split(/\r?\n/)
      .filter(Boolean);
  } catch {
    return []; // git grep exits 1 when nothing matches
  }
};
const exists = (path: string) => existsSync(path);
const pageDirs = (dir: string, found: string[] = []): string[] => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) pageDirs(path, found);
    else if (name === "page.tsx") found.push(dir);
  }
  return found;
};

describe("S-018 AC8 the env flag is gone (replaces S-038 AC10 hygiene)", () => {
  // Owner action (T9): agents may not edit .env*, so the first test stays red until the owner removes the name.
  it("AC8 .env.example no longer names SONGS_ADD_FROM_BROWSER", () => {
    const lines = readFileSync(".env.example", "utf8").split(/\r?\n/);
    expect(lines.filter((line) => line.includes("SONGS_ADD_FROM_BROWSER"))).toEqual([]);
  });
  it("AC8 no source, e2e setup or current doc mentions SONGS_ADD_FROM_BROWSER", () => {
    expect(
      tracked(
        "SONGS_ADD_FROM_BROWSER",
        "src",
        "scripts",
        "tests/e2e/server.ts",
        "README.md",
        "docs/architecture.md",
      ),
    ).toEqual([]);
  });
});

describe("S-018 AC4 AC5 structure that keeps the app locked", () => {
  it("AC4 the proxy is src/proxy.ts (Next 16), there is no middleware.ts, and it exports no runtime", () => {
    expect(exists("src/proxy.ts")).toBe(true);
    expect(exists("src/middleware.ts")).toBe(false);
    expect(exists("middleware.ts")).toBe(false);
    expect(readFileSync("src/proxy.ts", "utf8")).not.toMatch(/export\s+const\s+runtime/);
  });
  it("AC4 the root layout holds no learner data: books and songs load only inside (app)", () => {
    const root = readFileSync("src/app/layout.tsx", "utf8");
    expect(root).not.toMatch(/listBooks|listSongMenu|SidebarNav|MobileMenu/);
    expect(exists("src/app/(app)/layout.tsx")).toBe(true);
    expect(readFileSync("src/app/(app)/layout.tsx", "utf8")).toMatch(/getCurrentUser\(/);
  });
  it("AC4 the login page is outside (app) and loads no books or songs", () => {
    expect(exists("src/app/login/page.tsx")).toBe(true);
    for (const file of ["src/app/login/page.tsx", "src/app/login/LoginForm.tsx"])
      expect(readFileSync(file, "utf8"), file).not.toMatch(
        /listBooks|listSongMenu|listSongLinks|getReviewSession/,
      );
  });
  it("AC4 every learner page checks the session before reading data (requirePageUser)", () => {
    expect(exists("src/app/(app)")).toBe(true);
    const dirs = pageDirs("src/app/(app)");
    expect(dirs.map((d) => relative("src/app/(app)", d).split(sep).join("/")).sort()).toEqual(
      [
        "",
        "bible/[version]/[book]",
        "listen",
        "progress",
        "read/[version]/[chapter]",
        "read/[version]/[chapter]/edit",
        "review",
        "songs/[id]",
        "songs/[id]/edit",
        "songs/new",
        "songs/new/[id]",
        "songs/new/paste",
      ].sort(),
    );
    for (const dir of dirs) {
      const code = readdirSync(dir)
        .filter((name) => /\.tsx$/.test(name) && !/^loading|^layout/.test(name))
        .map((name) => readFileSync(join(dir, name), "utf8"))
        .join("\n");
      expect(code, dir).toMatch(/requirePageUser\(/);
    }
  });
  it("AC4 no learner page is left outside (app): only login, error and not-found live at the top", () => {
    const outside = readdirSync("src/app").filter((name) => {
      const path = join("src/app", name);
      return statSync(path).isDirectory() && !["(app)", "api", "login"].includes(name);
    });
    expect(outside).toEqual([]);
  });
  it("AC5 AC6 the audio route and every Server Action file call a session check", () => {
    expect(readFileSync("src/app/api/audio/[file]/route.ts", "utf8")).toMatch(
      /requireRequestUser\(/,
    );
    for (const file of [
      "src/app/(app)/review/actions.ts",
      "src/app/(app)/read/[version]/[chapter]/actions.ts",
      "src/app/(app)/songs/[id]/actions.ts",
    ])
      expect(readFileSync(file, "utf8"), file).toMatch(/requireActionUser\(/);
  });
});

describe("S-046 AC11 pasted lyrics stay out of the logs (licensing P6)", () => {
  it("AC11 `next dev` does not print the arguments of Server Actions", () => {
    expect(nextConfig.logging).toMatchObject({ serverFunctions: false });
  });
});
