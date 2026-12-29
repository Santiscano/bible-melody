// S-046 T9: publishes a waiting song of the e2e database the way the in-session procedure does
// (pull, write the Spanish, check, publish). Run by `songs-paste.spec.ts`. INVENTED lyrics only.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { closeDb } from "../../src/server/db/client";
import { publishSongFiles, pullSong } from "../../scripts/content/lib/songs";
import { SPANISH } from "../helpers/songs-api";

const videoId = process.argv[2];
const dir = await mkdtemp(join(tmpdir(), "e2e-paste-"));
try {
  await pullSong(videoId, { dir });
  const source = JSON.parse(await readFile(join(dir, videoId, "source.json"), "utf8")) as {
    lines: { idx: number; textEn: string }[];
  };
  const verses = source.lines.map((l) => {
    const textEs = SPANISH.get(l.textEn)!;
    return { ref: `${videoId}.${l.idx}`, textEs, phrasePairs: [{ en: l.textEn, es: textEs }] };
  });
  await writeFile(
    join(dir, videoId, "translation.json"),
    JSON.stringify({ method: "llm", model: "session", promptVersion: "v1", verses }),
  );
  await publishSongFiles(videoId, { dir });
} finally {
  await closeDb();
  await rm(dir, { recursive: true, force: true });
}
