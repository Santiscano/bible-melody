// Starts the production build against a throwaway database seeded with the fixture chapter.
// Needs `pnpm build` first.
import { spawn } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MongoMemoryServer } from "mongodb-memory-server";
import { closeDb } from "../../src/server/db/client";
import { ensureIndexes } from "../../src/server/db/indexes";
import { publishChapter } from "../../src/server/repositories/chapters";
import { publishSong } from "../../src/server/repositories/songs";
import { chapter, song, version } from "../helpers/fixtures";

const mongo = await MongoMemoryServer.create();
const audioDir = await mkdtemp(join(tmpdir(), "e2e-audio-"));
Object.assign(process.env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "e2e", AUDIO_DIR: audioDir });

// Silent MP3: 128 kbps, 44.1 kHz frames of 417 bytes (26.12 ms) with empty data.
const frame = Buffer.alloc(417);
frame.set([0xff, 0xfb, 0x90, 0x00]);
const frames = Math.ceil(chapter.audio.durationMs / 26.12);
await writeFile(join(audioDir, "fixture.mp3"), Buffer.concat(Array(frames).fill(frame)));

await ensureIndexes();
await publishChapter(version, chapter);
await publishSong(song);
await closeDb();

const next = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3100"],
  { stdio: "inherit", env: { ...process.env, NODE_OPTIONS: "" } },
);
next.on("exit", (code) => process.exit(code ?? 1));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => next.kill());
