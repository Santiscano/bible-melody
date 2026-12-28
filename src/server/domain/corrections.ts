import type { Chapter, LyricLine, PhrasePair, Song, Verse } from "@/schemas/content";
import { type GlossaryEntry, problemsOf } from "./translation";

/** Shorter than any spoken verse: a span under this is a mistake. */
export const MIN_VERSE_MS = 300;

/**
 * Moves one verse to new times (S-015). A neighbour that touched it, or that it now overlaps, gets
 * its shared boundary moved too, so no sound is lost or played twice. Null when a verse would end
 * up too short or outside the recording.
 */
export function moveVerse(
  verses: readonly Verse[],
  index: number,
  span: { startMs: number; endMs: number },
  durationMs: number,
): Verse[] | null {
  const old = verses[index];
  const corrected = (verse: Verse, change: Partial<Verse>): Verse => ({
    ...verse,
    ...change,
    timingMethod: "manual",
    timingConfidence: 1,
  });
  const next = verses.map((verse, i) => {
    if (i === index) return corrected(verse, span);
    if (i === index - 1 && (verse.endMs === old.startMs || verse.endMs > span.startMs))
      return verse.endMs === span.startMs ? verse : corrected(verse, { endMs: span.startMs });
    if (i === index + 1 && (verse.startMs === old.endMs || verse.startMs < span.endMs))
      return verse.startMs === span.endMs ? verse : corrected(verse, { startMs: span.endMs });
    return verse;
  });
  const touched = next.slice(Math.max(0, index - 1), index + 2);
  if (span.startMs < 0 || span.endMs > durationMs) return null;
  return touched.every((v) => v.endMs - v.startMs >= MIN_VERSE_MS) ? next : null;
}

type Translated = Pick<Verse, "textEn" | "textEs" | "phrasePairs" | "translation">;
export type ReviewedTranslation = Omit<Translated, "textEn">;

/**
 * The learner's review of a translation (S-016): the Spanish of each phrase, in order; the English
 * is fixed. Unchanged Spanish is only marked as reviewed. Otherwise it must pass every rule a new
 * translation passes, and the broken ones are returned.
 */
export function reviewTranslation(
  current: Translated,
  spanish: readonly string[],
  glossary: readonly GlossaryEntry[],
  now: Date,
): { ok: true; value: ReviewedTranslation } | { ok: false; problems: string[] } {
  const { textEn, textEs, phrasePairs, translation } = current;
  if (spanish.length !== phrasePairs.length) return { ok: false, problems: ["missing"] };
  if (phrasePairs.every((p, i) => p.es === spanish[i]))
    return {
      ok: true,
      value: { textEs, phrasePairs, translation: { ...translation, reviewed: true } },
    };
  const pairs: PhrasePair[] = phrasePairs.map(({ en }, i) => ({ en, es: spanish[i] }));
  const text = spanish.join(" ");
  const problems = problemsOf(
    { ref: "", n: 1, textEn },
    { ref: "", textEs: text, phrasePairs: pairs },
    glossary,
  );
  if (problems.length > 0) return { ok: false, problems };
  // A person wrote this text: it is no longer the work of the automatic producer.
  const { producer: _producer, ...origin } = translation;
  return {
    ok: true,
    value: {
      textEs: text,
      phrasePairs: pairs,
      translation: { ...origin, method: "manual", reviewed: true, translatedAt: now },
    },
  };
}

const translated = ({ textEs, phrasePairs, translation }: Translated): ReviewedTranslation => ({
  textEs,
  phrasePairs,
  translation,
});

/**
 * What a chapter becomes when it is published again (ADR-0016): reviewed Spanish stays while its
 * English is the same, and corrected times stay while the recording and the verses are the same.
 */
export function keepChapterCorrections(stored: Chapter | null, incoming: Chapter): Chapter {
  if (!stored) return incoming;
  const byRef = new Map(stored.verses.map((v) => [v.ref, v]));
  const sameAudio =
    stored.audio.url === incoming.audio.url &&
    stored.audio.durationMs === incoming.audio.durationMs &&
    stored.verses.length === incoming.verses.length &&
    incoming.verses.every((v) => byRef.get(v.ref)?.textEn === v.textEn);
  // All of them or none: mixing two alignments could make verses overlap.
  const keepTimes = sameAudio && stored.verses.some((v) => v.timingMethod === "manual");
  return {
    ...incoming,
    verses: incoming.verses.map((verse) => {
      const old = byRef.get(verse.ref);
      if (!old || old.textEn !== verse.textEn) return verse;
      const { startMs, endMs, timingMethod, timingConfidence } = old;
      return {
        ...verse,
        ...(keepTimes && { startMs, endMs, timingMethod, timingConfidence }),
        ...(old.translation.reviewed && translated(old)),
      };
    }),
  };
}

/** The same for a song. Lines are matched by their English: a chorus has one translation. */
export function keepSongCorrections(stored: Song | null, incoming: Song): Song {
  const reviewed = new Map<string, LyricLine>();
  for (const line of stored?.lines ?? [])
    if (line.translation.reviewed) reviewed.set(line.textEn, line);
  return {
    ...incoming,
    lines: incoming.lines.map((line) => {
      const old = reviewed.get(line.textEn);
      return old ? { ...line, ...translated(old) } : line;
    }),
  };
}
