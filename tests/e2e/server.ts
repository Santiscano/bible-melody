// Starts the production build against a throwaway database seeded with the fixture chapter.
// Needs `pnpm build` first.
import { spawn } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { MongoMemoryServer } from "mongodb-memory-server";
import { closeDb, getDb } from "../../src/server/db/client";
import { ensureIndexes } from "../../src/server/db/indexes";
import { publishChapter } from "../../src/server/repositories/chapters";
import { publishSong } from "../../src/server/repositories/songs";
import { chapter, song, version } from "../helpers/fixtures";
import { hashPassword } from "../../src/server/auth/password";
import {
  ADMIN_EMAIL,
  E2E_PASSWORD,
  E2E_TOKEN,
  MONGO_URI_FILE,
  NETWORK_LOG,
  USER_EMAIL,
} from "./constants";

const mongo = await MongoMemoryServer.create();
const audioDir = await mkdtemp(join(tmpdir(), "e2e-audio-"));
Object.assign(process.env, { MONGODB_URI: mongo.getUri(), MONGODB_DB: "e2e", AUDIO_DIR: audioDir });
// S-038: the add-a-song flow can never see the owner's real settings: every variable it reads is
// set here (an empty string counts as set, so `next start` does not load .env.local over it).
// S-018: adding songs needs an admin session, not a flag (the seeded users are below).
Object.assign(process.env, {
  SONGS_API_TOKEN: E2E_TOKEN,
  GEMINI_LYRICS_OPT_IN: "no",
  GEMINI_API_KEY: "",
  GEMINI_MODEL: "",
  GEMINI_DAILY_CALL_CAP: "",
  E2E_NETWORK_LOG: NETWORK_LOG,
});
await writeFile(NETWORK_LOG, "");
await writeFile(MONGO_URI_FILE, mongo.getUri());

// Silent MP3: 128 kbps, 44.1 kHz frames of 417 bytes (26.12 ms) with empty data.
const frame = Buffer.alloc(417);
frame.set([0xff, 0xfb, 0x90, 0x00]);
const frames = Math.ceil(chapter.audio.durationMs / 26.12);
await writeFile(join(audioDir, "fixture.mp3"), Buffer.concat(Array(frames).fill(frame)));

await ensureIndexes();
// S-018 (contract of the e2e seed): one admin and one basic user, signed in later through the UI by
// `auth.setup.ts`. Raw inserts with the real hash function: no registration exists in the app.
const passwordHash = await hashPassword(E2E_PASSWORD);
await (await getDb()).collection("users").insertMany([
  { email: ADMIN_EMAIL, passwordHash, role: "admin", createdAt: new Date() },
  { email: USER_EMAIL, passwordHash, role: "user", createdAt: new Date() },
] as never);
await publishChapter(version, chapter);
await publishSong(song);
// S-034 AC9: songs added through the API that are not published yet. Raw inserts on purpose: the
// learner pages must never read this collection, so the seed uses no app code for it.
const started = new Date("2026-01-01T00:00:00Z");
await (await getDb()).collection("song_ingestions").insertMany([
  {
    _id: "CCCCCCCCCCC" as never,
    status: "pendingTranslation",
    attempt: 1,
    title: "Pending Hidden Song",
    artist: "Hidden Artist",
    offsetMs: 0,
    lineCount: 1,
    startedAt: started,
    updatedAt: started,
  },
  {
    _id: "DDDDDDDDDDD" as never,
    status: "failed",
    reason: "lyricsNotFound",
    attempt: 1,
    title: "Failed Hidden Song",
    offsetMs: 0,
    startedAt: started,
    updatedAt: started,
  },
]);
if (process.env.E2E_LIVE) {
  // S-024 AC3 (opt-in, needs network): a chapter whose audio is NOT in AUDIO_DIR, so the route
  // redirects to the real openbible.com recording. Timings are shorter than that recording.
  // It reuses the JHN.1 fixture verses (refs stay JHN.1.*): only the audio path matters here.
  await publishChapter(version, {
    ...chapter,
    _id: "TEST:JHN.3",
    ref: "JHN.3",
    title: "Juan 3",
    audio: { ...chapter.audio, url: "/api/audio/BSB_43_Jhn_003_D.mp3" },
  });
}
await closeDb();

const next = spawn(
  process.execPath,
  // E2E_DEV (S-046 T9): the same seed and fakes under `next dev`, to read what it prints.
  [
    "node_modules/next/dist/bin/next",
    process.env.E2E_DEV ? "dev" : "start",
    "-H",
    "127.0.0.1",
    "-p",
    process.env.E2E_DEV ? "3101" : "3100",
  ],
  {
    stdio: "inherit",
    // The preload swaps `fetch` before Next boots: no request reaches YouTube, LRCLIB or Gemini.
    env: {
      ...process.env,
      NODE_OPTIONS: `--import ${pathToFileURL(join(process.cwd(), "tests", "e2e", "fake-network.mjs")).href}`,
    },
  },
);
next.on("exit", (code) => process.exit(code ?? 1));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => next.kill());
