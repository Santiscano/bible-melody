// Throwaway (S-000, AC3). Local speech recognition + word diff against BSB text. No uploads.
// Setup: cd out && npm init -y && npm i @huggingface/transformers mpg123-decoder
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const req = createRequire(new URL("./out/package.json", import.meta.url));
const load = (m) => import(pathToFileURL(req.resolve(m)).href);
const { MPEGDecoder } = await load("mpg123-decoder");
const { pipeline } = await load("@huggingface/transformers");
const asr = await pipeline("automatic-speech-recognition", "onnx-community/whisper-small.en_timestamped", { dtype: "q8" });
const norm = (s) => s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
const ref = [];
for (const line of (await readFile(new URL("out/bsb.txt", import.meta.url), "utf8")).split(/\r?\n/)) {
  const m = /^John 1:(\d+)\t(.*)$/.exec(line);
  if (m) for (const w of norm(m[2])) ref.push({ w, v: +m[1] });
}
for (const name of process.argv.slice(2)) {
  const dec = new MPEGDecoder(); await dec.ready;
  const { channelData, sampleRate } = dec.decode(new Uint8Array(await readFile(new URL(`out/jhn1-${name}.mp3`, import.meta.url))));
  const [L, R = L] = channelData, ratio = sampleRate / 16000, pcm = new Float32Array(Math.floor(L.length / ratio));
  for (let i = 0; i < pcm.length; i++) { const a = Math.floor(i * ratio), b = Math.max(a + 1, Math.floor((i + 1) * ratio)); let s = 0; for (let j = a; j < b; j++) s += (L[j] + R[j]) / 2; pcm[i] = s / (b - a); }
  // Cut at the quietest 50 ms frame between 14 s and 27 s so no window needs overlap merging.
  const F = 800, rms = Array.from({ length: Math.floor(pcm.length / F) }, (_, k) => { let e = 0; for (let q = k * F; q < (k + 1) * F; q++) e += pcm[q] ** 2; return e; });
  const smooth = rms.map((_, k) => rms.slice(Math.max(0, k - 3), k + 4).reduce((x, y) => x + y, 0));
  const out = { text: "", chunks: [] };
  for (let from = 0; from < rms.length; ) {
    let to = rms.length;
    if (to - from > 540) { to = from + 280; for (let k = to; k < from + 540; k++) if (smooth[k] < smooth[to]) to = k; }
    const part = await asr(pcm.slice(from * F, to * F), { return_timestamps: "word" });
    out.text += " " + part.text;
    for (const c of part.chunks) out.chunks.push({ text: c.text, timestamp: c.timestamp.map((t) => t === null ? null : +(t + from * F / 16000).toFixed(2)) });
    from = to;
  }
  await writeFile(new URL(`out/asr-${name}.json`, import.meta.url), JSON.stringify(out));
  const hyp = norm(out.text), D = Array.from({ length: ref.length + 1 }, () => new Uint16Array(hyp.length + 1));
  for (let i = 0; i <= ref.length; i++) for (let j = 0; j <= hyp.length; j++)
    D[i][j] = !i ? j : !j ? i : Math.min(D[i-1][j-1] + (ref[i-1].w !== hyp[j-1]), D[i-1][j] + 1, D[i][j-1] + 1);
  let i = ref.length, j = hyp.length; const ops = [];
  while (i || j) {
    const v = `v${ref[Math.max(0, i - 1)].v}`;
    if (i && j && D[i][j] === D[i-1][j-1] + (ref[i-1].w !== hyp[j-1])) { if (ref[i-1].w !== hyp[j-1]) ops.unshift(`${v}:${ref[i-1].w}>${hyp[j-1]}`); i--; j--; }
    else if (i && D[i][j] === D[i-1][j] + 1) { ops.unshift(`${v}:-${ref[i-1].w}`); i--; }
    else { ops.unshift(`${v}:+${hyp[j-1]}`); j--; }
  }
  const sec = pcm.length / 16000;
  console.log(`${name}: ${sec.toFixed(0)}s ${(ref.length / sec * 60).toFixed(0)}wpm ref=${ref.length} heard=${hyp.length} diffs=${ops.length}\n  ${ops.join(" ")}`);
}
