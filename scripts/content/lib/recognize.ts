import { access, readFile, writeFile } from "node:fs/promises";
import { env, pipeline } from "@huggingface/transformers";
import { MPEGDecoder } from "mpg123-decoder";
import type { HeardWord } from "./align";
import { FRAME, RATE, recognizeParts, type Chunk } from "./recognize-parts";
import {
  follower,
  speculate,
  spokenWords,
  withStamps,
  padded,
  type Decoder,
  type Run,
  type TensorClass,
} from "./speculate";

export const MODEL = "onnx-community/whisper-small.en_timestamped";
env.cacheDir = ".data/models"; // the default path is too long for Windows
/**
 * `ASR_GPU=1` runs the same model on the graphics card (Windows, DirectML) in full precision.
 * The merged decoder is only loaded because the library asks for it: see `gpuDecoder`.
 */
const RUN_ON = process.env.ASR_GPU
  ? ({
      device: { encoder_model: "dml", decoder_model_merged: "cpu" },
      dtype: { encoder_model: "fp32", decoder_model_merged: "q8" },
      session_options: { intraOpNumThreads: 2 },
    } as const)
  : ({ dtype: "q8" } as const);
const loadModel = () => pipeline("automatic-speech-recognition", MODEL, RUN_ON);
let model: ReturnType<typeof loadModel> | undefined;
const MIN_FRAMES = 280; // 14 s
const MAX_FRAMES = 540; // 27 s, under Whisper's 30 s window

/** What probably comes next in the chapter being heard. */
let next: (heard: string) => string = () => "";
let passes = { passes: 0, tokens: 0 };

type Session = Decoder & {
  constructor: { create(path: string, options: object): Promise<Decoder> };
};

/**
 * The decoder without a cache. The merged one copies 110 MB in every pass, which is most of its
 * time, and several processes would wait for each other.
 */
async function gpuDecoder(session: Session): Promise<Run> {
  const path = `${env.cacheDir}/${MODEL}/onnx/decoder_model.onnx`;
  await access(path).catch(async () => {
    const res = await fetch(`https://huggingface.co/${MODEL}/resolve/main/onnx/decoder_model.onnx`);
    if (!res.ok) throw new Error(`The decoder answered ${res.status}`);
    await writeFile(path, new Uint8Array(await res.arrayBuffer()));
  });
  const decoder = await session.constructor.create(path, { executionProviders: ["dml"] });
  return (feeds, outputs) => {
    const { input_ids, encoder_hidden_states } = feeds;
    const TensorOf = input_ids.constructor as TensorClass;
    const ids = padded(Array.from(input_ids.data as BigInt64Array, Number));
    const data = BigInt64Array.from(ids, BigInt);
    return decoder.run(
      {
        input_ids: new TensorOf("int64" as never, data as never, [1, ids.length]),
        encoder_hidden_states,
      },
      outputs,
    );
  };
}

async function loadFast() {
  const asr = await loadModel();
  const { sessions, generation_config } = asr.model as unknown as {
    sessions: Record<string, Session>;
    generation_config: { no_timestamps_token_id: number };
  };
  const stamps = generation_config.no_timestamps_token_id + 1;
  const merged = sessions.decoder_model_merged;
  const offer = (written: number[]) => {
    const rest = next(asr.tokenizer.decode(written, { skip_special_tokens: true }));
    const tokens = rest ? asr.tokenizer.encode(rest, { add_special_tokens: false }) : [];
    return withStamps(written, stamps, tokens);
  };
  passes = speculate(merged, offer, process.env.ASR_GPU ? await gpuDecoder(merged) : undefined);
  return asr;
}

/**
 * Word timestamps from local speech recognition. Nothing is uploaded. `text` is what the recording
 * should say: it only makes the work faster, the words returned are always the ones heard.
 */
export async function recognize(
  path: string,
  text = "",
): Promise<{ words: HeardWord[]; durationMs: number; levels: number[] }> {
  const pcm = await decode(path);
  const asr = await (model ??= loadFast());
  next = follower(spokenWords(text));
  const before = { ...passes };
  const words: HeardWord[] = await recognizeParts(pcm, splitAtSilence(pcm), async (part) => {
    const result = await asr(part, { return_timestamps: "word" });
    return ((Array.isArray(result) ? result[0] : result).chunks ?? []) as Chunk[];
  });
  console.log(
    `Model passes: ${passes.passes - before.passes} for ${passes.tokens - before.tokens} tokens`,
  );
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
