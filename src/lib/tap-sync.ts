// Tap-to-sync (S-046): pure logic shared by the browser and the server. The state is only the list
// of start times; lines are timed in order, so the next line is always `starts.length`.

/** The last line has nothing after it: it gets this long, unless the video ends first. */
const LAST_LINE_MS = 4000;
/** How far before a cleared time the video goes back, to tap it again. */
const REWIND_MS = 3000;

export function lastLineEndMs(startMs: number, durationMs: number): number {
  return Math.min(startMs + LAST_LINE_MS, durationMs > startMs ? durationMs : Infinity);
}

/** One sung line per row: ends trimmed, blank rows dropped; words, order and repeats stay. */
export const lyricLines = (text: string): string[] =>
  text
    .split(/\r\n|\r|\n/)
    .map((row) => row.trim())
    .filter(Boolean);

/**
 * Adds the video time as the start of the next line. The same list comes back when every line is
 * timed, the time is not after the last one, or the video is over.
 */
export function tap(
  starts: number[],
  lineCount: number,
  timeMs: number,
  durationMs: number,
): number[] {
  const time = Math.round(timeMs);
  const last = starts.at(-1);
  if (starts.length >= lineCount || time >= durationMs) return starts;
  if (last !== undefined && time <= last) return starts;
  return [...starts, time];
}

/** Clears the line at `index` and the ones after it. */
export const redoFrom = (starts: number[], index: number): number[] =>
  starts.slice(0, Math.max(0, index));

export const rewindTo = (startMs: number): number => Math.max(0, startMs - REWIND_MS);

/** After editing the lyrics: the times up to the first changed line. */
export function keepMatching(starts: number[], oldLines: string[], newLines: string[]): number[] {
  const changed = oldLines.findIndex((line, i) => newLines[i] !== line);
  return starts.slice(0, changed === -1 ? oldLines.length : changed);
}

/** The timed lines: each ends where the next one starts. */
export function timedLines(lines: string[], starts: number[], durationMs: number) {
  const end = Math.round(durationMs);
  return lines.slice(0, starts.length).map((textEn, idx) => ({
    idx,
    startMs: starts[idx],
    endMs: starts[idx + 1] ?? lastLineEndMs(starts[idx], end),
    textEn,
  }));
}
