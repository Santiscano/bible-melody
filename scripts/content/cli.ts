// Content pipeline, run locally: pnpm content <ingest-text|ingest-audio|align|check|publish> [JHN.1]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import { Chapter, PhrasePair } from "../../src/schemas/content";
import { closeDb } from "../../src/server/db/client";
import { ensureIndexes } from "../../src/server/db/indexes";
import { publishChapter } from "../../src/server/repositories/chapters";
import { BSB, CHAPTERS } from "./catalog";
import { alignVerses, checkTimings, snapToSilence, tokens } from "./lib/align";
import { parseBsbChapter } from "./lib/bsb";
import { MODEL, recognize } from "./lib/recognize";
import { validateTranslation } from "./lib/translation";

const [command, chapterRef = "JHN.1"] = process.argv.slice(2);
const source = CHAPTERS[chapterRef];
if (!source)
  throw new Error(`Unknown chapter ${chapterRef}. Known: ${Object.keys(CHAPTERS).join(", ")}`);

const base = `scripts/content/data/BSB/${chapterRef}`;
const files = {
  raw: "scripts/content/data/raw/bsb.txt",
  text: `${base}/text.json`,
  audioMeta: `${base}/audio.json`,
  align: `${base}/align.json`,
  translation: `${base}/translation.json`,
  audio: `${process.env.AUDIO_DIR || ".data/audio"}/${source.audioFile}`,
};

const TextFile = z.object({
  fetchedAt: z.coerce.date(),
  verses: z.array(z.object({ ref: z.string(), n: z.number(), textEn: z.string() })),
});
const AudioFile = z.object({ fetchedAt: z.coerce.date(), url: z.url() });
const AlignFile = z.object({
  durationMs: z.number(),
  timings: z.array(
    z.object({ ref: z.string(), startMs: z.number(), endMs: z.number(), confidence: z.number() }),
  ),
});
const TranslationFile = z.object({
  method: z.enum(["llm", "mt", "manual"]),
  model: z.string(),
  promptVersion: z.string(),
  verses: z.array(
    z.object({ ref: z.string(), textEs: z.string(), phrasePairs: z.array(PhrasePair) }),
  ),
});
const Glossary = z.array(z.object({ en: z.string(), es: z.array(z.string()).min(1) }));

async function save(path: string, data: string | Uint8Array) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
  console.log("Saved", path);
}
const saveJson = (path: string, data: unknown) => save(path, JSON.stringify(data, null, 2));
const load = async <T>(schema: z.ZodType<T>, path: string): Promise<T> =>
  schema.parse(JSON.parse(await readFile(path, "utf8")));

async function download(url: string): Promise<Uint8Array> {
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

async function ingestText() {
  const raw = await download(BSB.textUrl);
  const { bookName, bookCode, chapter, verses, omitted } = source;
  const parsed = parseBsbChapter(
    new TextDecoder().decode(raw),
    bookName,
    bookCode,
    chapter,
    verses,
    omitted,
  );
  await save(files.raw, raw);
  await saveJson(files.text, { fetchedAt: new Date(), verses: parsed });
}

async function ingestAudio() {
  const url = BSB.audioBaseUrl + source.audioFile;
  await save(files.audio, await download(url));
  await saveJson(files.audioMeta, { fetchedAt: new Date(), url });
}

async function align() {
  const { verses } = await load(TextFile, files.text);
  console.log("Recognizing speech locally. This takes a few minutes…");
  const { words, durationMs, levels } = await recognize(files.audio);
  const { timings: rough, differences } = alignVerses(verses, words, durationMs);
  const timings = snapToSilence(rough, levels);
  await saveJson(files.align, { model: MODEL, durationMs, timings, differences, words });

  const low = timings.filter((t) => t.confidence < 0.8);
  const gaps = timings.filter((t, i) => i > 0 && t.startMs - timings[i - 1].endMs > 3000);
  console.log(
    `Verses: ${timings.length}. Low confidence: ${low.map((t) => `${t.ref} (${t.confidence})`).join(", ") || "none"}`,
  );
  console.log(`Gaps over 3 s before: ${gaps.map((t) => t.ref).join(", ") || "none"}`);
  const joined = timings.filter((t, i) => i > 0 && t.startMs === timings[i - 1].endMs);
  console.log(`No pause before: ${joined.map((t) => t.ref).join(", ") || "none"}`);
  console.log(`First verse starts at ${timings[0].startMs} ms`);
  console.log("Words heard differently (check them: audio and text must match):");
  for (const d of differences) console.log(`  ${d.ref}: text "${d.expected}" / heard "${d.heard}"`);
}

/** Builds the chapter document, failing on any translation that breaks a rule. */
async function build(): Promise<Chapter> {
  const text = await load(TextFile, files.text);
  const audio = await load(AudioFile, files.audioMeta);
  const aligned = await load(AlignFile, files.align);
  const { verses: translated, ...origin } = await load(TranslationFile, files.translation);
  const glossary = await load(Glossary, "scripts/content/glossary.json");
  const problems: string[] = [];

  const verses = text.verses.map((v) => {
    const t = translated.find((x) => x.ref === v.ref);
    const timing = aligned.timings.find((x) => x.ref === v.ref);
    if (!t || !timing) {
      problems.push(`${v.ref}: missing ${t ? "timing" : "translation"}`);
      return null;
    }
    for (const rule of validateTranslation(v.textEn, t, glossary))
      problems.push(`${v.ref}: ${rule}`);
    return {
      ...v,
      textEs: t.textEs,
      phrasePairs: t.phrasePairs,
      startMs: timing.startMs,
      endMs: timing.endMs,
      timingMethod: "forced" as const,
      timingConfidence: timing.confidence,
      translation: { ...origin, reviewed: false },
    };
  });
  const words = new Map(text.verses.map((v) => [v.ref, tokens(v.textEn).length]));
  const timing = checkTimings(aligned.timings.map((t) => ({ ...t, words: words.get(t.ref) ?? 0 })));
  problems.push(...timing.errors);
  for (const warning of timing.warnings) console.warn("Warning:", warning);
  console.log(`Translations waiting for human review: ${translated.length}`);
  if (problems.length) throw new Error(`Content not publishable:\n  ${problems.join("\n  ")}`);

  const provenance = {
    source: "bereanbible.com",
    version: "BSB",
    license: `Public domain (${BSB.licenseUrl})`,
  };
  return Chapter.parse({
    _id: `BSB:${chapterRef}`,
    versionId: "BSB",
    ref: chapterRef,
    title: source.titleEs,
    audio: {
      url: `/api/audio/${source.audioFile}`,
      durationMs: aligned.durationMs,
      narrator: BSB.narrator,
      attribution: BSB.audioAttribution,
      provenance: {
        ...provenance,
        source: "openbible.com",
        url: audio.url,
        fetchedAt: audio.fetchedAt,
      },
    },
    verses: verses.filter((v) => v !== null),
    provenance: { ...provenance, url: BSB.textUrl, fetchedAt: text.fetchedAt },
  });
}

async function publish() {
  const chapter = await build();
  await ensureIndexes();
  await publishChapter(BSB.version, chapter);
  console.log(
    `Published ${chapter._id}: ${chapter.verses.length} verses, ${JSON.stringify(chapter).length} bytes`,
  );
  await closeDb();
}

const commands: Record<string, () => Promise<unknown>> = {
  "ingest-text": ingestText,
  "ingest-audio": ingestAudio,
  align,
  check: async () => console.log(`Valid: ${(await build()).verses.length} verses`),
  publish,
};
if (!commands[command])
  throw new Error(`Usage: pnpm content <${Object.keys(commands).join("|")}> [chapter]`);
await commands[command]();
