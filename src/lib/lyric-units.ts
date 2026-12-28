import type { PhrasePair } from "@/schemas/content";

type Line = { idx: number; startMs: number; endMs: number; textEn: string };
/** What one lyric card holds: one line, or a short one joined with the next (docs/learning-method.md). */
export type LyricUnit = {
  /** `idx` of its first line. A repeated unit has the key of its first appearance. */
  key: number;
  /** `idx` of every line it joins. */
  lines: number[];
  startMs: number;
  endMs: number;
};

/** Lines with fewer words than this join the next one. */
const MIN_WORDS = 4;
/** A longer silence than this between two lines (an interlude) keeps them apart. */
const MAX_GAP_MS = 3000;

const words = (text: string) => text.match(/[\p{L}\p{N}'’]+/gu) ?? [];
const plain = (text: string) => words(text).join(" ").toLowerCase();

/** Every line belongs to exactly one unit; units with the same words share the key of the first. */
export function lyricUnits(lines: readonly Line[]): LyricUnit[] {
  const units: LyricUnit[] = [];
  const firstOf = new Map<string, number>();
  for (let i = 0; i < lines.length;) {
    let text = lines[i].textEn;
    let last = i;
    while (
      words(text).length < MIN_WORDS &&
      lines[last + 1] &&
      lines[last + 1].startMs - lines[last].endMs <= MAX_GAP_MS
    )
      text += ` ${lines[++last].textEn}`;
    const id = plain(text);
    const key = firstOf.get(id) ?? lines[i].idx;
    firstOf.set(id, key);
    units.push({
      key,
      lines: lines.slice(i, last + 1).map((l) => l.idx),
      startMs: lines[i].startMs,
      endMs: lines[last].endMs,
    });
    i = last + 1;
  }
  return units;
}

/** The unit whose card a line belongs to: the first appearance of those words, or undefined. */
export function unitOfLine(units: readonly LyricUnit[], idx: number): LyricUnit | undefined {
  const own = units.find((u) => u.lines.includes(idx));
  return own && units.find((u) => u.key === own.key);
}

/** Texts of a unit, one lyric line per row. The wording is never changed. */
export function unitText(
  unit: LyricUnit,
  lines: readonly (Line & { textEs: string; phrasePairs: PhrasePair[] })[],
) {
  const own = lines.filter((l) => unit.lines.includes(l.idx));
  return {
    textEn: own.map((l) => l.textEn).join("\n"),
    textEs: own.map((l) => l.textEs).join("\n"),
    phrasePairs: own.flatMap((l) => l.phrasePairs),
  };
}
