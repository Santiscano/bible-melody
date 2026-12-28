import type { HeardWord } from "./align";

export const RATE = 16_000;
export const FRAME = 800; // 50 ms
/** Room for a last word that ends right at the cut. */
const SLACK_MS = 500;
/** No verse has this long without a word starting, except for speech left out. */
const GAP_MS = 6000;
const SPEECH_MS = 2500;
const LOUD = 1e-4; // mean square of a frame, -40 dB: voice, not a pause
const TRIES = 3;

export type Chunk = { text: string; timestamp: [number, number | null] };
/** Recognizes one part of the audio; times are seconds from the start of that part. */
export type AskChunk = (pcm: Float32Array) => Promise<Chunk[]>;

/**
 * Recognizes every part. Whisper sometimes returns times past the end of the part it heard and
 * leaves speech out (ROM.2.1 came back as only "Audio Bible Romans chapter 2" at 28 s of a 16 s
 * part). Such a part is heard again as two halves cut at its quietest moment. Other times it stops
 * early with correct times (PSA.25 came back as only its title): then the stretch with voice and no
 * words is heard again alone.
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
  tries = TRIES,
  heard?: HeardWord[],
): Promise<HeardWord[]> {
  const first = heard ?? toWords(await ask(pcm.slice(from, to)), from);
  // A part of a few frames is too short to cut in two.
  if (to - from < 4 * FRAME) return first;
  if (fits(first, from, to)) return tries > 1 ? fillGap(pcm, first, from, to, ask, tries) : first;
  const cut = quietest(
    pcm,
    from + Math.floor((to - from) * 0.3),
    from + Math.floor((to - from) * 0.7),
  );
  const half = async (start: number, end: number) => {
    const heard = toWords(await ask(pcm.slice(start, end)), start);
    // Only the half that is still wrong is split again.
    return fits(heard, start, end) || tries <= 1
      ? heard
      : recognizePart(pcm, start, end, ask, tries - 1, heard);
  };
  const a = await half(from, cut);
  const b = await half(cut, to);
  const fixed = fits(a, from, cut) && fits(b, cut, to);
  console.warn(
    `Heard the part at ${from / RATE} s again in two halves: ${fixed ? "fixed" : "still impossible"}`,
  );
  if (fixed) return [...a, ...b];
  // PSA.113: its first seconds never make sense, but the rest of the part does.
  const possible = [
    ...a.filter((w) => fits([w], from, cut)),
    ...b.filter((w) => fits([w], cut, to)),
  ];
  const before = first.filter((w) => fits([w], from, to)).length;
  return possible.length >= before + 3 ? possible : first;
}

const at = (ms: number) => Math.round((ms / 1000) * RATE);

/** Hears again every stretch where there is voice but no word was recognized. */
async function fillGap(
  pcm: Float32Array,
  words: HeardWord[],
  from: number,
  to: number,
  ask: AskChunk,
  tries: number,
): Promise<HeardWord[]> {
  // Punctuation comes back alone and with wrong times: only real words count.
  const real = words.filter((w) => /[\p{L}\p{N}]/u.test(w.text));
  let filled = words;
  // -1 is the stretch before the first word.
  for (let i = -1; i < real.length; i++) {
    const start = i < 0 ? from : at(real[i].startMs);
    const end = i + 1 < real.length ? at(real[i + 1].startMs) : to;
    if (end - start < at(GAP_MS)) continue;
    // The end of the last word is not reliable, but its pause comes soon after it starts.
    const cut = i < 0 ? from : quietest(pcm, start + at(300), start + at(2500));
    if (voiceMs(pcm, cut, end) < SPEECH_MS) continue;
    const more = await recognizePart(pcm, cut, end, ask, tries - 1);
    const found = more.length >= 3 && fits(more, cut, end);
    console.warn(`Heard ${cut / RATE} s to ${end / RATE} s again: ${more.length} words`);
    if (!found) continue;
    const next = i < 0 ? 0 : filled.indexOf(real[i]) + 1;
    filled = [...filled.slice(0, next), ...more, ...filled.slice(next)];
  }
  return filled;
}

function voiceMs(pcm: Float32Array, from: number, to: number): number {
  let frames = 0;
  for (let f = from; f + FRAME <= to; f += FRAME)
    if (pcm.subarray(f, f + FRAME).reduce((sum, x) => sum + x * x, 0) / FRAME > LOUD) frames += 1;
  return (frames * FRAME * 1000) / RATE;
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
