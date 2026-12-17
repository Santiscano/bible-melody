import { readFile } from "node:fs/promises";
import { env, pipeline } from "@huggingface/transformers";
import { MPEGDecoder } from "mpg123-decoder";
import type { HeardWord } from "./align";

export const MODEL = "onnx-community/whisper-small.en_timestamped";
env.cacheDir = ".data/models"; // the default path is too long for Windows
const RATE = 16_000;
const FRAME = 800; // 50 ms
const MIN_FRAMES = 280; // 14 s
const MAX_FRAMES = 540; // 27 s, under Whisper's 30 s window

/** Word timestamps from local speech recognition. Nothing is uploaded. */
export async function recognize(
  path: string,
): Promise<{ words: HeardWord[]; durationMs: number; levels: number[] }> {
  const pcm = await decode(path);
  const asr = await pipeline("automatic-speech-recognition", MODEL, { dtype: "q8" });
  const words: HeardWord[] = [];
  for (const [from, to] of splitAtSilence(pcm)) {
    const offset = (from / RATE) * 1000;
    const result = await asr(pcm.slice(from, to), { return_timestamps: "word" });
    const { chunks = [] } = Array.isArray(result) ? result[0] : result;
    for (const { text, timestamp } of chunks) {
      const start = timestamp[0] * 1000;
      const end = (timestamp[1] ?? timestamp[0] + 0.3) * 1000;
      words.push({ text, startMs: Math.round(offset + start), endMs: Math.round(offset + end) });
    }
  }
  return { words, durationMs: Math.floor((pcm.length / RATE) * 1000), levels: loudness(pcm) };
}

/** Loudness in dB for every 10 ms. */
function loudness(pcm: Float32Array): number[] {
  const size = RATE / 100;
  return Array.from({ length: Math.floor(pcm.length / size) }, (_, f) => {
    const energy = pcm.subarray(f * size, (f + 1) * size).reduce((sum, x) => sum + x * x, 0);
    return Math.round(10 * Math.log10(energy / size + 1e-12));
  });
}

async function decode(path: string): Promise<Float32Array> {
  const decoder = new MPEGDecoder();
  await decoder.ready;
  const { channelData, sampleRate } = decoder.decode(new Uint8Array(await readFile(path)));
  decoder.free();
  const ratio = sampleRate / RATE;
  const out = new Float32Array(Math.floor(channelData[0].length / ratio));
  for (let i = 0; i < out.length; i++) {
    const from = Math.floor(i * ratio);
    const to = Math.max(from + 1, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (const channel of channelData) for (let k = from; k < to; k++) sum += channel[k];
    out[i] = sum / ((to - from) * channelData.length);
  }
  return out;
}

/** Cuts at the quietest moment between 14 and 27 s, so no word is split and no overlap is needed. */
export function splitAtSilence(pcm: Float32Array): [number, number][] {
  const energy = Array.from({ length: Math.ceil(pcm.length / FRAME) }, (_, f) =>
    pcm.subarray(f * FRAME, (f + 1) * FRAME).reduce((sum, x) => sum + x * x, 0),
  );
  const around = (f: number) => energy.slice(Math.max(0, f - 3), f + 4).reduce((a, b) => a + b, 0);
  const parts: [number, number][] = [];
  let from = 0;
  while (energy.length - from > MAX_FRAMES) {
    let cut = from + MIN_FRAMES;
    for (let f = cut; f < from + MAX_FRAMES; f++) if (around(f) < around(cut)) cut = f;
    parts.push([from * FRAME, cut * FRAME]);
    from = cut;
  }
  parts.push([from * FRAME, pcm.length]);
  return parts;
}
