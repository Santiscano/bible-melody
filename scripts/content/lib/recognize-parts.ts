import type { HeardWord } from "./align";

export const RATE = 16_000;
export const FRAME = 800; // 50 ms
/** Room for a last word that ends right at the cut. */
const SLACK_MS = 500;

export type Chunk = { text: string; timestamp: [number, number | null] };
/** Recognizes one part of the audio; times are seconds from the start of that part. */
export type AskChunk = (pcm: Float32Array) => Promise<Chunk[]>;

/**
 * Recognizes every part. Whisper sometimes returns times past the end of the part it heard and
 * leaves speech out (ROM.2.1 came back as only "Audio Bible Romans chapter 2" at 28 s of a 16 s
 * part). Such a part is heard again as two halves cut at its quietest moment.
 */
export async function recognizeParts(
  pcm: Float32Array,
  parts: [number, number][],
  ask: AskChunk,
): Promise<HeardWord[]> {
  const words: HeardWord[] = [];
  for (const [from, to] of parts) words.push(...(await recognizePart(pcm, from, to, ask)));
  return words;
}

async function recognizePart(
  pcm: Float32Array,
  from: number,
  to: number,
  ask: AskChunk,
): Promise<HeardWord[]> {
  const first = toWords(await ask(pcm.slice(from, to)), from);
  // A part of a few frames is too short to cut in two.
  if (fits(first, from, to) || to - from < 4 * FRAME) return first;
  const cut = quietest(
    pcm,
    from + Math.floor((to - from) * 0.3),
    from + Math.floor((to - from) * 0.7),
  );
  const a = toWords(await ask(pcm.slice(from, cut)), from);
  const b = toWords(await ask(pcm.slice(cut, to)), cut);
  const fixed = fits(a, from, cut) && fits(b, cut, to);
  console.warn(
    `Heard the part at ${from / RATE} s again in two halves: ${fixed ? "fixed" : "still impossible"}`,
  );
  return fixed ? [...a, ...b] : first;
}

function toWords(chunks: Chunk[], from: number): HeardWord[] {
  const offset = (from / RATE) * 1000;
  return chunks.map(({ text, timestamp }) => ({
    text,
    startMs: Math.round(offset + timestamp[0] * 1000),
    endMs: Math.round(offset + (timestamp[1] ?? timestamp[0] + 0.3) * 1000),
  }));
}

function fits(words: HeardWord[], from: number, to: number): boolean {
  const endMs = (to / RATE) * 1000 + SLACK_MS;
  const startMs = (from / RATE) * 1000;
  return words.every((w) => w.startMs >= startMs && w.endMs <= endMs);
}

/** Start of the quietest 50 ms frame between two samples. */
function quietest(pcm: Float32Array, from: number, to: number): number {
  let best = from;
  let bestEnergy = Infinity;
  for (let at = from; at + FRAME <= to; at += FRAME) {
    const energy = pcm.subarray(at, at + FRAME).reduce((sum, x) => sum + x * x, 0);
    if (energy < bestEnergy) [best, bestEnergy] = [at, energy];
  }
  return best;
}
