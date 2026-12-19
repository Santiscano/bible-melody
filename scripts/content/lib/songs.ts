// Song steps of the content pipeline that are testable without the CLI (S-034).
import { mkdir, writeFile } from "node:fs/promises";
import { parseYouTubeId } from "../../../src/lib/youtube";
import { fetchSongSource } from "../../../src/server/services/songs/sources";

export const SONGS_DIR = "scripts/content/data/songs";
const LINK_TIMEOUT_MS = 30_000;

const WHY = {
  videoUnavailable: "YouTube did not answer for this video (private, removed or not found)",
  lyricsNotFound: "LRCLIB has no synced lyrics for this id",
  lyricsUnavailable: "LRCLIB did not answer, try again later",
  interrupted: "interrupted",
  internalError: "internal error",
} as const;

/**
 * Reads the video title and the synced lyrics and writes `<dir>/<videoId>/source.json`.
 * `dir` and `fetch` are injected by tests; the CLI uses the defaults.
 */
export async function ingestSongToFile(
  link: string,
  lrclibId: string,
  options: { dir?: string; fetch?: typeof fetch } = {},
): Promise<void> {
  const videoId = parseYouTubeId(link);
  if (!videoId) throw new Error(`Not a YouTube video link: ${link}`);
  const id = Number(lrclibId);
  if (!Number.isInteger(id) || id <= 0) throw new Error(`Not an LRCLIB id: ${lrclibId}`);
  const result = await fetchSongSource(link, id, {
    fetch: options.fetch,
    timeoutMs: LINK_TIMEOUT_MS,
  });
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
