import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const root = resolve(__dirname, "../..");
const chapter = "scripts/content/data/BSB/JHN.1";
let cwd: string;

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), "content-cli-"));
  mkdirSync(join(cwd, chapter), { recursive: true });
  cpSync(join(root, "scripts/content/glossary.json"), join(cwd, "scripts/content/glossary.json"));
  // Invented text: tests never carry Scripture.
  const verses = [{ ref: "JHN.1.1", n: 1, textEn: "The boat is small. The lake is calm." }];
  writeFileSync(join(cwd, chapter, "text.json"), JSON.stringify({ fetchedAt: new Date(), verses }));
  writeFileSync(join(cwd, "es.txt"), "#1\nLa barca es pequeña.\nEl lago está tranquilo.\n");
});
afterEach(() => rmSync(cwd, { recursive: true, force: true }));

describe("S-014 / AC-1 content CLI", () => {
  it("writes the phrase pairs of a chapter from the Spanish lines of a file", () => {
    execFileSync(
      process.execPath,
      [
        "--conditions=react-server",
        "--import",
        new URL(`file:///${join(root, "node_modules/tsx/dist/loader.mjs").replaceAll("\\", "/")}`)
          .href,
        join(root, "scripts/content/cli.ts"),
        "pairs",
        "JHN.1",
        "es.txt",
      ],
      {
        cwd,
        stdio: "pipe",
        env: { ...process.env, TSX_TSCONFIG_PATH: join(root, "tsconfig.json") },
      },
    );
    const saved = JSON.parse(readFileSync(join(cwd, chapter, "translation.json"), "utf8"));
    expect(saved.verses).toEqual([
      {
        ref: "JHN.1.1",
        textEs: "La barca es pequeña. El lago está tranquilo.",
        phrasePairs: [
          { en: "The boat is small.", es: "La barca es pequeña." },
          { en: "The lake is calm.", es: "El lago está tranquilo." },
        ],
      },
    ]);
  }, 30_000);
});
