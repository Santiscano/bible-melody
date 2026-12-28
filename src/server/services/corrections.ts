import "server-only";
import {
  type CorrectionResult,
  type EditItem,
  type EditView,
  SaveTimingInput,
  SaveTranslationInput,
} from "@/schemas/corrections";
import type { LyricLine, Verse } from "@/schemas/content";
import { moveVerse, reviewTranslation } from "../domain/corrections";
import { loadGlossary } from "../domain/glossary";
import { findChapter, replaceVerses } from "../repositories/chapters";
import { findFullSong, replaceLines } from "../repositories/songs";

/** False when the page showed other Spanish than the stored one. */
/** Also asked of the requested Spanish: an answer lost on the way makes the page send it again. */
const isCurrent = ({ phrasePairs }: Verse | LyricLine, shown: readonly string[]) =>
  phrasePairs.length === shown.length && phrasePairs.every((p, i) => p.es === shown[i]);
const base = ({ textEn, textEs, phrasePairs, translation }: Verse | LyricLine) => ({
  textEn,
  textEs,
  phrasePairs,
  reviewed: translation.reviewed,
});
const verseItem = (v: Verse): EditItem => ({
  key: v.ref,
  label: String(v.n),
  ...base(v),
  startMs: v.startMs,
  endMs: v.endMs,
});
const lineItem = (l: LyricLine): EditItem => ({
  key: String(l.idx),
  label: String(l.idx + 1),
  ...base(l),
});

export async function getChapterEdit(id: string): Promise<EditView | null> {
  const chapter = await findChapter(id);
  if (!chapter) return null;
  const { url, durationMs } = chapter.audio;
  return {
    id,
    title: chapter.title,
    audio: { url, durationMs },
    items: chapter.verses.map(verseItem),
  };
}

export async function getSongEdit(id: string): Promise<EditView | null> {
  const song = await findFullSong(id);
  if (!song) return null;
  return { id, title: `${song.title} · ${song.artist}`, items: song.lines.map(lineItem) };
}

/** Another window saved in between: read again and apply the change to what is there now. */
const TRIES = 3;

export async function saveVerseTiming(input: unknown): Promise<CorrectionResult> {
  const parsed = SaveTimingInput.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid_input" };
  const { chapterId, verseRef, startMs, endMs, shown } = parsed.data;
  for (let i = 0; i < TRIES; i++) {
    const chapter = await findChapter(chapterId);
    const index = chapter?.verses.findIndex((v) => v.ref === verseRef) ?? -1;
    if (!chapter || index < 0) return { ok: false, code: "verse_not_found" };
    const old = chapter.verses[index];
    const span = { startMs, endMs };
    const isAt = (s: typeof span) => old.startMs === s.startMs && old.endMs === s.endMs;
    if (!isAt(shown) && !isAt(span)) return { ok: false, code: "stale" };
    const verses = moveVerse(chapter.verses, index, span, chapter.audio.durationMs);
    if (!verses) return { ok: false, code: "bad_times" };
    if (await replaceVerses(chapter, verses)) return { ok: true, items: verses.map(verseItem) };
  }
  return { ok: false, code: "server_error" };
}

export async function saveVerseTranslation(input: unknown, now: Date): Promise<CorrectionResult> {
  const parsed = SaveTranslationInput.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid_input" };
  const { id, key, textEn, spanish, shown } = parsed.data;
  const glossary = await loadGlossary();
  for (let i = 0; i < TRIES; i++) {
    const chapter = await findChapter(id);
    const verse = chapter?.verses.find((v) => v.ref === key);
    if (!chapter || verse?.textEn !== textEn) return { ok: false, code: "verse_not_found" };
    if (!isCurrent(verse, shown) && !isCurrent(verse, spanish)) return { ok: false, code: "stale" };
    const review = reviewTranslation(verse, spanish, glossary, now);
    if (!review.ok) return { ok: false, code: "broken_rules", problems: review.problems };
    const verses = chapter.verses.map((v) => (v === verse ? { ...v, ...review.value } : v));
    if (await replaceVerses(chapter, verses)) return { ok: true, items: verses.map(verseItem) };
  }
  return { ok: false, code: "server_error" };
}

/** Every line with the same English gets the same Spanish, so a chorus is reviewed once. */
export async function saveLyricTranslation(input: unknown, now: Date): Promise<CorrectionResult> {
  const parsed = SaveTranslationInput.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid_input" };
  const { id, key, textEn, spanish, shown } = parsed.data;
  const glossary = await loadGlossary();
  for (let i = 0; i < TRIES; i++) {
    const song = await findFullSong(id);
    const line = song?.lines.find((l) => String(l.idx) === key);
    if (!song || line?.textEn !== textEn) return { ok: false, code: "line_not_found" };
    if (!isCurrent(line, shown) && !isCurrent(line, spanish)) return { ok: false, code: "stale" };
    const review = reviewTranslation(line, spanish, glossary, now);
    if (!review.ok) return { ok: false, code: "broken_rules", problems: review.problems };
    const lines = song.lines.map((l) => (l.textEn === textEn ? { ...l, ...review.value } : l));
    if (await replaceLines(song, lines)) return { ok: true, items: lines.map(lineItem) };
  }
  return { ok: false, code: "server_error" };
}
