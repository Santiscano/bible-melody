export type LrcLine = { idx: number; startMs: number; endMs: number; textEn: string };

const STAMP = /\[(\d+):(\d{2})(?:[.:](\d{1,3}))?\]/g;
/** A line with no lyrics gets this long, unless the song ends first. */
const LAST_LINE_MS = 4000;

/**
 * Lines of an LRC file. Each line ends where the next timestamp starts, including the empty ones
 * that mark instrumental parts. Metadata tags such as [ar:...] are ignored.
 */
export function parseLrc(lrc: string, durationMs: number): LrcLine[] {
  const marks: { startMs: number; text: string }[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(STAMP)];
    if (stamps.length === 0) continue;
    const text = raw.replace(STAMP, "").trim();
    for (const [, min, sec, frac = "0"] of stamps) {
      const ms = Number(frac.padEnd(3, "0"));
      marks.push({ startMs: (Number(min) * 60 + Number(sec)) * 1000 + ms, text });
    }
  }
  marks.sort((a, b) => a.startMs - b.startMs);
  // Marks that share a time become one line, so every line lasts some time.
  const merged = marks.reduce<typeof marks>((all, mark) => {
    const last = all.at(-1);
    if (last?.startMs === mark.startMs)
      last.text = [last.text, mark.text].filter(Boolean).join(" ");
    else all.push({ ...mark });
    return all;
  }, []);
  const lines: LrcLine[] = [];
  merged.forEach((mark, i) => {
    if (!mark.text) return;
    const songEnd = durationMs > mark.startMs ? durationMs : Infinity;
    const next = merged[i + 1]?.startMs ?? Math.min(mark.startMs + LAST_LINE_MS, songEnd);
    lines.push({ idx: lines.length, startMs: mark.startMs, endMs: next, textEn: mark.text });
  });
  return lines;
}

const sameText = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * A chorus repeats its lines: translate each different line once, then give every repeat the
 * same Spanish, so the mirror is consistent and each line is paid for once.
 */
export function repeatsOnce<L extends { ref: string; textEn: string }>(lines: L[]) {
  const first = new Map<string, L>();
  for (const l of lines) if (!first.has(sameText(l.textEn))) first.set(sameText(l.textEn), l);
  const unique = [...first.values()];
  const textOf = new Map(unique.map((l) => [l.ref, sameText(l.textEn)]));
  const spread = <T extends { ref: string }>(translations: T[]): T[] => {
    const byText = new Map(translations.map((t) => [textOf.get(t.ref), t]));
    return lines.flatMap((l) => {
      const t = byText.get(sameText(l.textEn));
      return t ? [{ ...t, ref: l.ref }] : [];
    });
  };
  return { unique, spread };
}
