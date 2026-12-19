import type { Translation } from "./translation";

type Verse = { ref: string; n: number; textEn: string };

/** Cuts a verse after . ? ! ; : (closing quotes stay with their sentence). */
export function splitSegments(textEn: string): string[] {
  return textEn
    .split(/(?<=[.?!;:][”’"')\]]*)\s+/u)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Compact view of a chapter to translate: `#n`, then one English segment per line. */
export function formatDump(verses: readonly Verse[]): string {
  return verses.map((v) => `#${v.n}\n${splitSegments(v.textEn).join("\n")}\n`).join("");
}

/**
 * Reads the Spanish written for a dump: under each `#n`, one line per English segment.
 * A line `^` joins that segment to the previous pair; lines `english || spanish` set the pairs by hand.
 */
export function parseSpanish(input: string, verses: readonly Verse[]): Translation[] {
  const blocks = new Map<number, string[]>();
  let current: string[] | undefined;
  for (const raw of input.split(/\r?\n/)) {
    const line = raw.trim();
    const head = /^#(\d+)$/.exec(line);
    if (head) blocks.set(Number(head[1]), (current = []));
    else if (line && current) current.push(line);
  }
  return verses.map((v) => {
    const lines = blocks.get(v.n);
    if (!lines) throw new Error(`${v.ref}: missing`);
    let pairs: { en: string; es: string }[];
    if (lines.some((l) => l.includes("||"))) {
      pairs = lines.map((l) => {
        const [en, es] = l.split("||").map((s) => s.trim());
        if (!en || !es) throw new Error(`${v.ref}: bad explicit line "${l}"`);
        return { en, es };
      });
    } else {
      const segments = splitSegments(v.textEn);
      if (lines.length !== segments.length)
        throw new Error(
          `${v.ref}: ${lines.length} Spanish lines for ${segments.length} English segments`,
        );
      pairs = [];
      segments.forEach((en, i) => {
        const last = pairs[pairs.length - 1];
        if (lines[i] !== "^") pairs.push({ en, es: lines[i] });
        else if (last) last.en = `${last.en} ${en}`;
        else throw new Error(`${v.ref}: ^ on the first segment`);
      });
    }
    return { ref: v.ref, textEs: pairs.map((p) => p.es).join(" "), phrasePairs: pairs };
  });
}
