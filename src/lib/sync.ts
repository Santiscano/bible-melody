type Span = { startMs: number; endMs: number };

const HYSTERESIS_MS = 50;
const PAD_START_MS = 150;
const PAD_END_MS = 250;
/** Players notice the end of a clip some milliseconds late: never leave that to the next verse. */
const GUARD_MS = 80;

/**
 * Index of the last verse that has started at `timeMs`, or -1 before the first one.
 * `previous` keeps the current verse while time is within 50 ms of its start, to avoid flicker.
 */
export function currentVerseIndex(verses: readonly Span[], timeMs: number, previous = -1): number {
  let lo = 0;
  let hi = verses.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (verses[mid].startMs <= timeMs) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (previous === found + 1 && previous < verses.length) {
    if (verses[previous].startMs - timeMs <= HYSTERESIS_MS) return previous;
  }
  return found;
}

/** Playback window for one verse: padded, but never reaching into the neighbouring verses. */
export function clipBounds(verses: readonly Span[], index: number): Span {
  const verse = verses[index];
  const before = index > 0 ? verses[index - 1].endMs : 0;
  const after = index < verses.length - 1 ? verses[index + 1].startMs - GUARD_MS : Infinity;
  return {
    startMs: Math.max(verse.startMs - PAD_START_MS, Math.min(before, verse.startMs)),
    endMs: Math.min(verse.endMs + PAD_END_MS, Math.max(after, verse.endMs)),
  };
}

/** Locates each phrase in the text, keeping the characters between them. Null if they do not match. */
export function splitPhrases(
  text: string,
  phrases: readonly string[],
): { text: string; after: string }[] | null {
  const starts: number[] = [];
  let from = 0;
  for (const phrase of phrases) {
    const at = text.indexOf(phrase, from);
    if (at < 0) return null;
    starts.push(at);
    from = at + phrase.length;
  }
  return phrases.map((phrase, i) => ({
    text: phrase,
    after: text.slice(starts[i] + phrase.length, starts[i + 1] ?? text.length),
  }));
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Short Spanish label for a review interval. */
export function formatInterval(minutes: number): string {
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))} min`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h`;
  const days = Math.round(minutes / 1440);
  if (days < 30) return count(days, "día", "días");
  if (days < 365) return count(Math.round(days / 30), "mes", "meses");
  return count(Math.round(days / 365), "año", "años");
}

/** Clock text for a playback position, such as 1:05 or 1:02:05. */
export function formatClock(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  const [h, m, s] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}
