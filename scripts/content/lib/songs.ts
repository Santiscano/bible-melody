// Song steps of the content pipeline that are testable without the CLI (S-034).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import { parseYouTubeId } from "../../../src/lib/youtube";
import { PhrasePair, Song } from "../../../src/schemas/content";
import { SongSource, SongTranslation } from "../../../src/schemas/songs";
import { Glossary, loadGlossary } from "../../../src/server/domain/glossary";
import { assembleSong, lineVerses } from "../../../src/server/domain/song-build";
import { ensureIndexes } from "../../../src/server/db/indexes";
import {
  findPendingSource,
  markIngestionPublished,
} from "../../../src/server/repositories/song-ingestions";
import { publishSong } from "../../../src/server/repositories/songs";
import {
  fetchSongSource,
  type LrclibDeadlineStore,
} from "../../../src/server/services/songs/sources";

export const SONGS_DIR = "scripts/content/data/songs";
const LINK_TIMEOUT_MS = 30_000;

export const TranslationFile = z.object({
  method: z.enum(["llm", "mt", "manual"]),
  model: z.string(),
  promptVersion: z.string(),
  verses: z.array(
    z.object({ ref: z.string(), textEs: z.string(), phrasePairs: z.array(PhrasePair) }),
  ),
});
export { Glossary, lineVerses };

export const loadJson = async <T>(schema: z.ZodType<T>, path: string): Promise<T> =>
  schema.parse(JSON.parse(await readFile(path, "utf8")));

/** Files of one song under `dir` (default: the gitignored songs folder). */
export function songPaths(videoId: string, dir: string = SONGS_DIR) {
  if (!/^[\w-]{11}$/.test(videoId)) throw new Error(`Not a YouTube video id: ${videoId}`);
  const base = `${dir}/${videoId}`;
  return { videoId, base, source: `${base}/source.json`, translation: `${base}/translation.json` };
}

/**
 * Writes the lines of an API-added song (status `pendingTranslation`) as `source.json`, the same
 * file `song-ingest` writes, so translate/check/publish work unchanged. Refuses any other song.
 */
export async function pullSong(videoId: string, options: { dir?: string } = {}): Promise<void> {
  const files = songPaths(videoId, options.dir);
  const pending = await findPendingSource(videoId);
  if (!pending?.source) throw new Error(`${videoId} is not waiting for its translation`);
  const source = SongSource.parse({
    ...pending.source,
    title: pending.title,
    artist: pending.artist,
    offsetMs: pending.offsetMs,
  });
  await mkdir(files.base, { recursive: true });
  await writeFile(files.source, JSON.stringify(source, null, 2));
  console.log("Saved", files.source);
  console.log(`${pending.title} - ${pending.artist}: ${source.lines.length} lines (${videoId})`);
}

/**
 * Builds the publishable `Song` from source.json + translation.json, or throws listing every
 * broken line. The checks live in `assembleSong`, shared with the server (S-035).
 */
export async function buildSong(videoId: string, options: { dir?: string } = {}): Promise<Song> {
  const files = songPaths(videoId, options.dir);
  const source = await loadJson(SongSource, files.source);
  const translation = await loadJson(SongTranslation, files.translation);
  return assembleSong(source, translation, await loadGlossary());
}

const WHY = {
  videoUnavailable: "YouTube did not answer for this video (private, removed or not found)",
  lyricsNotFound: "LRCLIB has no synced lyrics for this id",
  lyricsAmbiguous: "LRCLIB has several entries for this song",
  lyricsUnavailable: "LRCLIB did not answer, try again later",
  interrupted: "interrupted",
  internalError: "internal error",
} as const;

/** "45 s", "2 min 5 s", "1 h 3 min": the wait rounded up to whole seconds, never "0 s". */
export function formatWait(ms: number): string {
  const total = Math.max(1, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  if (h > 0) return m > 0 ? `${h} h ${m} min` : `${h} h`;
  if (m > 0) return sec > 0 ? `${m} min ${sec} s` : `${m} min`;
  return `${sec} s`;
}

/**
 * Reads the video title and the synced lyrics and writes `<dir>/<videoId>/source.json`.
 * `dir` and `fetch` are injected by tests; the CLI uses the defaults.
 */
export async function ingestSongToFile(
  link: string,
  lrclibId: string,
  options: { dir?: string; fetch?: typeof fetch; deadlines?: LrclibDeadlineStore } = {},
): Promise<void> {
  const videoId = parseYouTubeId(link);
  if (!videoId) throw new Error(`Not a YouTube video link: ${link}`);
  const id = Number(lrclibId);
  if (!Number.isInteger(id) || id <= 0) throw new Error(`Not an LRCLIB id: ${lrclibId}`);
  const result = await fetchSongSource(link, id, {
    fetch: options.fetch,
    timeoutMs: LINK_TIMEOUT_MS,
    deadlines: options.deadlines,
  });
  if (!result.ok && result.retryAtMs !== undefined) {
    throw new Error(
      `Song not ingested: LRCLIB asked to wait, try again in ${formatWait(result.retryAtMs - Date.now())} (lyricsUnavailable)`,
    );
  }
  if (!result.ok) throw new Error(`Song not ingested: ${WHY[result.reason]} (${result.reason})`);
  const { source } = result;
  const path = `${options.dir ?? SONGS_DIR}/${videoId}/source.json`;
  await mkdir(`${options.dir ?? SONGS_DIR}/${videoId}`, { recursive: true });
  await writeFile(path, JSON.stringify(source, null, 2));
  console.log("Saved", path);
  console.log(
    `${source.lrclib.artistName} - ${source.lrclib.trackName}: ${source.lines.length} lines (${videoId})`,
  );
}

/**
 * The whole `song-publish` step: build and check the song from its files, make sure the
 * indexes exist, write it to `songs`, then close the API ingestion record (a no-op for songs
 * that never came through the API). Returns the published song.
 */
export async function publishSongFiles(
  videoId: string,
  options: { dir?: string } = {},
): Promise<Song> {
  const song = await buildSong(videoId, options);
  await ensureIndexes();
  await publishSong(song);
  await markIngestionPublished(videoId);
  return song;
}
