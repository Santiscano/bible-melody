export type HeardWord = { text: string; startMs: number; endMs: number };
export type Timing = { ref: string; startMs: number; endMs: number; confidence: number };
export type Difference = { ref: string; expected: string; heard: string };

export function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/['’‘]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

const MISPLACED_MS = 1000;

/** Matches recognized words to the known verse text (word-level Levenshtein). */
export function alignVerses(
  verses: readonly { ref: string; textEn: string }[],
  heardWords: readonly HeardWord[],
  durationMs: number,
): { timings: Timing[]; differences: Difference[] } {
  const ref = verses.flatMap((v, verse) => tokens(v.textEn).map((word) => ({ word, verse })));
  const spoken = heardWords
    .filter((h) => tokens(h.text).length > 0) // not stray punctuation
    // Nor a word marked long after the next one: the recognizer added it at the end of a part.
    .filter((h, k, all) => !(all[k + 1]?.startMs < h.startMs - MISPLACED_MS));
  const heard = spoken.flatMap((h, k) => {
    // The recognizer sometimes ends a word seconds late, over the following ones.
    const next = spoken.slice(k + 1).find((w) => w.startMs > h.startMs)?.startMs ?? Infinity;
    const endMs = Math.min(h.endMs, next);
    return tokens(h.text).map((word) => ({ word, startMs: h.startMs, endMs }));
  });

  const width = heard.length + 1;
  const cost = new Uint32Array((ref.length + 1) * width);
  for (let i = 0; i <= ref.length; i++) cost[i * width] = i;
  // Words heard before the first verse word are the spoken heading: they are free.
  for (let i = 1; i <= ref.length; i++) {
    for (let j = 1; j < width; j++) {
      const change = ref[i - 1].word === heard[j - 1].word ? 0 : 1;
      cost[i * width + j] = Math.min(
        cost[(i - 1) * width + j - 1] + change,
        cost[(i - 1) * width + j] + 1,
        cost[i * width + j - 1] + 1,
      );
    }
  }

  const times: ((typeof heard)[number] | null)[] = ref.map(() => null);
  const matched = ref.map(() => false);
  const exact = verses.map(() => 0);
  const differences: Difference[] = [];
  let i = ref.length;
  let j = heard.length;
  while (i > 0) {
    const verse = ref[i - 1].verse;
    const here = cost[i * width + j];
    const same = j > 0 && ref[i - 1].word === heard[j - 1].word;
    if (j > 0 && here === cost[(i - 1) * width + j - 1] + (same ? 0 : 1)) {
      times[i - 1] = heard[j - 1];
      if (same) {
        exact[verse]++;
        matched[i - 1] = true;
      } else
        differences.unshift({
          ref: verses[verse].ref,
          expected: ref[i - 1].word,
          heard: heard[j - 1].word,
        });
      i--;
      j--;
    } else if (here === cost[(i - 1) * width + j] + 1) {
      differences.unshift({ ref: verses[verse].ref, expected: ref[i - 1].word, heard: "" });
      i--;
    } else {
      differences.unshift({ ref: verses[verse].ref, expected: "", heard: heard[j - 1].word });
      j--;
    }
  }

  // Two words heard as one ("some time", "sometime") start together.
  for (let k = ref.length - 1; k > 0; k--)
    if (!times[k - 1] && times[k]?.word === ref[k - 1].word + ref[k].word) times[k - 1] = times[k];

  // The word before a missed opening word is the spoken heading: never take the start from it.
  const opening = ref.findIndex((r, k) => r.verse === 0 && matched[k]);
  if (opening > 0) for (let k = 0; k < opening; k++) times[k] = times[opening];

  const filled = interpolate(times, durationMs);
  const timings = verses.map((v, index) => {
    const mine = filled.filter((_, k) => ref[k].verse === index);
    return {
      ref: v.ref,
      startMs: Math.round(mine[0].startMs),
      endMs: Math.round(mine[mine.length - 1].endMs),
      confidence: Math.round((exact[index] / mine.length) * 100) / 100,
    };
  });
  if (opening !== 0) timings[0].confidence = Math.min(timings[0].confidence, 0.5);
  for (let k = 0; k < timings.length; k++) {
    const t = timings[k];
    if (k > 0) t.startMs = Math.max(t.startMs, timings[k - 1].endMs);
    if (t.endMs <= t.startMs) {
      t.endMs = t.startMs + 1;
      t.confidence = Math.min(t.confidence, 0.5);
    }
  }
  return { timings, differences };
}

const FRAME_MS = 10;
const QUIET_DB = -50;
const MIN_SILENCE_MS = 80;
/** The recognizer marks words about this much after their first sound. */
const LAG_MS = 150;

/**
 * Moves verse limits to the silences really heard, because recognized word times can be some
 * hundred milliseconds off. `levels` has one loudness value in dB per 10 ms.
 */
export function snapToSilence(timings: readonly Timing[], levels: readonly number[]): Timing[] {
  const silences: { from: number; to: number }[] = [];
  for (let f = 0, from = -1; f <= levels.length; f++) {
    const quiet = f < levels.length && levels[f] < QUIET_DB;
    if (quiet && from < 0) from = f;
    if (!quiet && from >= 0) {
      if ((f - from) * FRAME_MS >= MIN_SILENCE_MS)
        silences.push({ from: from * FRAME_MS, to: f * FRAME_MS });
      from = -1;
    }
  }

  /** The pause before a word: long, ending near its expected first sound, not after the word. */
  const pauseBefore = (startMs: number) => {
    const score = (s: { from: number; to: number }) =>
      s.to - s.from - Math.abs(s.to - (startMs - LAG_MS));
    const near = silences.filter((s) => s.from <= startMs + 100 && s.to >= startMs - 500);
    if (near.length) return near.reduce((best, s) => (score(s) > score(best) ? s : best));
    let quietest = Math.max(0, Math.round((startMs - 2 * LAG_MS) / FRAME_MS));
    // Stop before the recognized start: by then the first word is already sounding.
    for (let f = quietest; f * FRAME_MS <= startMs - 100 && f < levels.length; f++)
      if (levels[f] < levels[quietest]) quietest = f;
    return { from: quietest * FRAME_MS, to: quietest * FRAME_MS };
  };

  const out = timings.map((t) => ({ ...t }));
  out.forEach((t, i) => {
    const pause = pauseBefore(timings[i].startMs);
    t.startMs = pause.to;
    if (i > 0) out[i - 1].endMs = pause.from;
  });
  const last = out[out.length - 1];
  last.endMs = Math.min(last.endMs, levels.length * FRAME_MS);
  const ending = silences.find((s) => s.to >= last.endMs && s.from >= last.endMs - 500);
  if (ending) last.endMs = ending.from;
  return out;
}

/** Errors block publishing. Warnings ask for a human to listen. */
export function checkTimings(timings: readonly (Timing & { words: number })[]): {
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];
  timings.forEach((t, i) => {
    if (t.endMs <= t.startMs) errors.push(`${t.ref}: ends before it starts`);
    else if (i > 0 && t.startMs < timings[i - 1].endMs)
      errors.push(`${t.ref}: overlaps the previous verse`);
    const rate = t.words / ((t.endMs - t.startMs) / 1000);
    if (t.confidence < 0.8) warnings.push(`${t.ref}: low timing confidence (${t.confidence})`);
    if (rate < 1 || rate > 4.5)
      warnings.push(`${t.ref}: unusual pace (${rate.toFixed(1)} words/s)`);
  });
  return { errors, warnings };
}

/** Spreads words that were not recognized evenly between their recognized neighbours. */
function interpolate(
  times: readonly ({ startMs: number; endMs: number } | null)[],
  durationMs: number,
): { startMs: number; endMs: number }[] {
  const out: { startMs: number; endMs: number }[] = [];
  for (let k = 0; k < times.length; k++) {
    const known = times[k];
    if (known) {
      out.push(known);
      continue;
    }
    let end = k;
    while (end < times.length && !times[end]) end++;
    const from = out[k - 1]?.endMs ?? 0;
    const to = times[end]?.startMs ?? durationMs;
    const step = Math.max(0, to - from) / (end - k);
    for (let m = 0; k + m < end; m++) {
      out.push({ startMs: from + m * step, endMs: from + (m + 1) * step });
    }
    k = end - 1;
  }
  return out;
}
