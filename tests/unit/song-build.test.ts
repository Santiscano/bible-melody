// S-035 T1: one pure builder and one set of checks for both translation producers (AC2),
// plus the parity guard: the song built today from the invented fixture must not change.
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Verse } from "@/schemas/content";
import * as songSchemas from "@/schemas/songs";
import { SongSource } from "@/schemas/songs";
import { buildSong } from "../../scripts/content/lib/songs";
import { problemsOf } from "../../scripts/content/lib/translate";
import {
  LORD_LYRICS,
  VIDEO,
  brokenReconstruction,
  loadBuild,
  loadGlossary,
  missingLine,
  validLines,
  wrongGlossary,
  type Unit,
} from "../helpers/gemini-fake";

const FIXTURES = join(process.cwd(), "tests", "fixtures", "songs");
const readJson = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const goldenSong = readJson(join(FIXTURES, "golden-song.json"));
const translationFile = readJson(join(FIXTURES, "golden-translation.json")) as {
  method: string;
  model: string;
  promptVersion: string;
  verses: { ref: string; textEs: string; phrasePairs: { en: string; es: string }[] }[];
};
const glossary = readJson(join(process.cwd(), "scripts", "content", "glossary.json"));
const source = () => SongSource.parse(readJson(join(FIXTURES, "golden-source.json")));
const roundTrip = (v: unknown) => JSON.parse(JSON.stringify(v));
const withProducer = (song: typeof goldenSong, producer: string) => ({
  ...song,
  lines: song.lines.map((l: { translation: object }) => ({
    ...l,
    translation: { ...l.translation, producer },
  })),
});

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "song-build-"));
  await mkdir(join(dir, VIDEO), { recursive: true });
  await cp(join(FIXTURES, "golden-source.json"), join(dir, VIDEO, "source.json"));
  await cp(join(FIXTURES, "golden-translation.json"), join(dir, VIDEO, "translation.json"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe("S-035 test fixtures are themselves correct", () => {
  const units: Unit[] = LORD_LYRICS.map((textEn, i) => ({ ref: `${i + 1}`, textEn }));
  const verse = (u: Unit) => ({ ref: u.ref, n: 1, textEn: u.textEn });
  const answer = async (res: Response) =>
    ((await res.json()) as { candidates: { content: { parts: { text: string }[] } }[] })
      .candidates[0].content.parts[0].text;
  const lines = async (res: Response) =>
    (JSON.parse(await answer(res)) as { lines: ReturnType<typeof validLines> }).lines;

  it("every canned valid line passes today's validators with the real glossary", () => {
    for (const l of validLines(units)) {
      const u = units.find((x) => x.ref === l.ref)!;
      expect(problemsOf(verse(u), l, glossary), l.ref).toEqual([]);
    }
  });
  it("each broken canned answer breaks exactly the rule it is named for", async () => {
    const check = async (res: Response, rule: string | "missing") => {
      const got = await lines(res);
      const bad = units
        .map((u) => ({
          u,
          p: problemsOf(
            verse(u),
            got.find((g) => g.ref === u.ref),
            glossary,
          ),
        }))
        .filter((x) => x.p.length);
      expect(bad.length).toBeGreaterThan(0);
      expect(bad[0].p).toContain(rule);
    };
    await check(missingLine(units), "missing");
    await check(brokenReconstruction(units), "english-reconstruction");
    await check(wrongGlossary(units), "glossary");
  });
});

describe("S-035 parity: today's song build is unchanged by the move", () => {
  it("the script path builds the golden song captured before the refactor (producer aside)", async () => {
    const built = roundTrip(await buildSong(VIDEO, { dir }));
    const stripped = {
      ...built,
      lines: built.lines.map((l: { translation: Record<string, unknown> }) => {
        const translation = { ...l.translation };
        delete translation.producer;
        return { ...l, translation };
      }),
    };
    expect(stripped).toEqual(goldenSong);
  });
});

describe("S-035 AC2 same shape and same checks as in-session", () => {
  it("AC2 the in-session path stores producer 'session' on every line", async () => {
    const built = roundTrip(await buildSong(VIDEO, { dir }));
    expect(built).toEqual(withProducer(goldenSong, "session"));
  });
  it("AC2 SongTranslation defaults the producer to 'session' and accepts only 'session' | 'gemini'", () => {
    expect("SongTranslation" in songSchemas, "SongTranslation is exported").toBe(true);
    const { SongTranslation } = songSchemas as unknown as {
      SongTranslation: {
        parse(v: unknown): { producer: string };
        safeParse(v: unknown): { success: boolean };
      };
    };
    expect(SongTranslation.parse(translationFile).producer).toBe("session");
    expect(SongTranslation.parse({ ...translationFile, producer: "gemini" }).producer).toBe(
      "gemini",
    );
    expect(SongTranslation.safeParse({ ...translationFile, producer: "chatgpt" }).success).toBe(
      false,
    );
  });
  it("AC2 a stored line may carry producer and translatedAt (licensing G6)", () => {
    const at = new Date("2026-12-19T20:00:00.000Z");
    const parsed = Verse.shape.translation.parse({
      method: "llm",
      model: "gemini-3.8-flash",
      promptVersion: "songs-v1",
      reviewed: false,
      producer: "gemini",
      translatedAt: at,
    });
    expect(parsed).toMatchObject({ producer: "gemini", translatedAt: at });
  });
  it.each(["session", "gemini"])(
    "AC2 assembleSong builds the same song from a '%s' translation (producer aside)",
    async (producer) => {
      const { assembleSong } = await loadBuild();
      const song = roundTrip(assembleSong(source(), { ...translationFile, producer }, glossary));
      expect(song).toEqual(withProducer(goldenSong, producer));
    },
  );
  it.each(["session", "gemini"])(
    "AC2 assembleSong refuses missing, reconstruction, glossary and repeat-mismatch for '%s'",
    async (producer) => {
      const { assembleSong } = await loadBuild();
      const run = (verses: typeof translationFile.verses, src = source()) =>
        assembleSong(src, { ...translationFile, producer, verses }, glossary);
      const problemsFor = (fn: () => unknown) => {
        try {
          fn();
        } catch (error) {
          return error as Error & { problems: string[] };
        }
        throw new Error("assembleSong did not throw");
      };

      const missing = problemsFor(() => run(translationFile.verses.slice(1)));
      expect(missing.problems).toContain(`${VIDEO}.0: missing`);

      const broken = problemsFor(() =>
        run(
          translationFile.verses.map((v, i) =>
            i === 0 ? { ...v, phrasePairs: [{ en: "Something else", es: v.textEs }] } : v,
          ),
        ),
      );
      expect(broken.problems).toContain(`${VIDEO}.0: english-reconstruction`);

      // a repeated chorus line given a different (valid) Spanish
      const alt = "Una linterna junto a la orilla callada";
      const repeat = problemsFor(() =>
        run(
          translationFile.verses.map((v) =>
            v.ref === `${VIDEO}.3`
              ? { ...v, textEs: alt, phrasePairs: [{ en: "Lantern on the quiet shore", es: alt }] }
              : v,
          ),
        ),
      );
      expect(repeat.problems).toContain(`${VIDEO}.3: repeat-mismatch`);
      // only the pairs differ: still a mismatch
      const pairsOnly = problemsFor(() =>
        run(
          translationFile.verses.map((v) =>
            v.ref === `${VIDEO}.4`
              ? {
                  ...v,
                  phrasePairs: [
                    { en: "Carry me", es: "Llévame" },
                    { en: "where rivers run", es: "por donde corren los ríos" },
                  ],
                }
              : v,
          ),
        ),
      );
      expect(pairsOnly.problems).toContain(`${VIDEO}.4: repeat-mismatch`);
      expect(pairsOnly.message).not.toMatch(/Lantern|Carry me|Llévame|farol/);

      // glossary: a song whose line says "Lord"
      const lordSource = SongSource.parse({
        ...readJson(join(FIXTURES, "golden-source.json")),
        lines: [{ idx: 0, startMs: 1000, endMs: 4000, textEn: LORD_LYRICS[0] }],
      });
      const wrong = problemsFor(() =>
        run(
          [
            {
              ref: `${VIDEO}.0`,
              textEs: "Alaba al Dueño de las luces del puerto",
              phrasePairs: [
                { en: "Praise the Lord", es: "Alaba al Dueño" },
                { en: "of the harbor lights", es: "de las luces del puerto" },
              ],
            },
          ],
          lordSource,
        ),
      );
      expect(wrong.problems).toContain(`${VIDEO}.0: glossary`);
      expect(wrong.message).not.toMatch(/Praise the Lord|Dueño/);
    },
  );
  it("AC2 loadGlossary returns the owner's glossary.json unchanged", async () => {
    const { loadGlossary: load } = await loadGlossary();
    expect(await load()).toEqual(glossary);
  });
});
