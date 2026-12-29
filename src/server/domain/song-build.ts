import { Song } from "@/schemas/content";
import type { SongSource, SongTranslation } from "@/schemas/songs";
import { repeatsOnce } from "./lrc";
import { problemsOf, type GlossaryEntry, type Translation, type Unit } from "./translation";

/** Lyric lines as the translator's input: one "verse" per line. */
export const lineVerses = (s: SongSource): Unit[] =>
  s.lines.map((l) => ({ ref: `${s.videoId}.${l.idx}`, n: l.idx + 1, textEn: l.textEn }));

/** Thrown with the broken rules as `"<ref>: <rule>"`; never carries lyric or Spanish text. */
export class SongNotPublishable extends Error {
  constructor(readonly problems: string[]) {
    super(`Song not publishable:\n  ${problems.join("\n  ")}`);
    this.name = "SongNotPublishable";
  }
}

const sameTranslation = (a: Translation, b: Translation) =>
  a.textEs === b.textEs && JSON.stringify(a.phrasePairs) === JSON.stringify(b.phrasePairs);

/**
 * Builds the publishable `Song` from the source lines and a translation (in-session or Gemini),
 * or throws `SongNotPublishable` listing every broken line. Title, artist and offset come from
 * the source when it carries them (API and pasted songs), else from LRCLIB and 0 (file-only songs).
 * Besides the faithful-translation rules, a repeated line must carry the first one's Spanish.
 */
export function assembleSong(
  source: SongSource,
  translation: SongTranslation,
  glossary: readonly GlossaryEntry[],
): Song {
  const { verses: translated, ...origin } = translation;
  const units = lineVerses(source);
  const found = (ref: string) => translated.find((x) => x.ref === ref);
  const problems: string[] = [];
  for (const unit of units)
    for (const p of problemsOf(unit, found(unit.ref), glossary)) problems.push(`${unit.ref}: ${p}`);

  const { unique, spread } = repeatsOnce(units);
  const firsts = unique.flatMap((u) => found(u.ref) ?? []);
  const expected = new Map(spread(firsts).map((t) => [t.ref, t]));
  for (const unit of units) {
    const actual = found(unit.ref);
    const wanted = expected.get(unit.ref);
    if (actual && wanted && !sameTranslation(actual, wanted))
      problems.push(`${unit.ref}: repeat-mismatch`);
  }
  if (problems.length) throw new SongNotPublishable(problems);

  const lines = source.lines.map(({ idx, startMs, endMs, textEn }, i) => {
    const t = found(units[i].ref)!;
    return {
      idx,
      startMs,
      endMs,
      textEn,
      textEs: t.textEs,
      phrasePairs: t.phrasePairs,
      translation: { ...origin, reviewed: false },
    };
  });
  const { lrclib, pasted, fetchedAt } = source;
  const license = "Copyrighted by its authors and publishers. Personal study use only.";
  return Song.parse({
    _id: source.videoId,
    youtubeVideoId: source.videoId,
    title: source.title ?? lrclib?.trackName,
    artist: source.artist ?? lrclib?.artistName,
    channelTitle: source.channelTitle,
    offsetMs: source.offsetMs ?? 0,
    lines,
    lyrics: lrclib
      ? {
          source: "lrclib",
          lrclibId: lrclib.id,
          url: lrclib.url,
          fetchedAt,
          license,
          ...(lrclib.foundBy && { foundBy: lrclib.foundBy }),
        }
      : { source: "pasted", origin: pasted, fetchedAt, license },
    video: { url: source.videoUrl, title: source.videoTitle, fetchedAt },
  });
}
