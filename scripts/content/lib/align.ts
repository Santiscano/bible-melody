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

/** Matches recognized words to the known verse text (word-level Levenshtein). */
export function alignVerses(
  verses: readonly { ref: string; textEn: string }[],
  heardWords: readonly HeardWord[],
  durationMs: number,
): { timings: Timing[]; differences: Difference[] } {
  const ref = verses.flatMap((v, verse) => tokens(v.textEn).map((word) => ({ word, verse })));
  const heard = heardWords.flatMap((h) =>
    tokens(h.text).map((word) => ({ word, startMs: h.startMs, endMs: h.endMs })),
  );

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

  const times: ({ startMs: number; endMs: number } | null)[] = ref.map(() => null);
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
