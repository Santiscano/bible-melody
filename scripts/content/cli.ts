// Content pipeline, run locally:
//   pnpm content <ingest-text|ingest-audio|align|translate|check|publish> JHN.1
//   pnpm content dump JHN.1 > es.txt, write the Spanish lines, then pnpm content pairs JHN.1 es.txt
//   pnpm content book JHN [1-21]   every step for each chapter, skipping finished ones, plus a report
//   pnpm content song-ingest <youtube link> <lrclib id>, then song-translate|song-check|song-publish <video id>
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import { parseYouTubeId } from "../../src/lib/youtube";
import { Chapter, PhrasePair, Song } from "../../src/schemas/content";
import { closeDb } from "../../src/server/db/client";
import { ensureIndexes } from "../../src/server/db/indexes";
import { publishChapter } from "../../src/server/repositories/chapters";
import { publishSong } from "../../src/server/repositories/songs";
import { BSB, chapterSource, type ChapterSource } from "./catalog";
import { alignVerses, checkTimings, snapToSilence, tokens } from "./lib/align";
import { parseBsbChapter } from "./lib/bsb";
import { claudeTranslator, MODEL as TRANSLATOR, PROMPT_VERSION } from "./lib/claude";
import { MODEL, recognize } from "./lib/recognize";
import { parseLrc, repeatsOnce } from "./lib/lrc";
import { problemsOf, translateVerses } from "./lib/translate";
import { formatDump, parseSpanish } from "./lib/pairs";
import { validateTranslation } from "./lib/translation";

const RAW = "scripts/content/data/raw/bsb.txt";

function paths(chapterRef: string) {
  const source = chapterSource(chapterRef);
  if (!source) throw new Error(`Unknown chapter ${chapterRef}. Use a book code and number: JHN.3`);
  const base = `scripts/content/data/BSB/${chapterRef}`;
  return {
    ref: chapterRef,
    source,
    text: `${base}/text.json`,
    audioMeta: `${base}/audio.json`,
    align: `${base}/align.json`,
    translation: `${base}/translation.json`,
    audio: `${process.env.AUDIO_DIR || ".data/audio"}/${source.audioFile}`,
  };
}
type Files = ReturnType<typeof paths>;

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
  differences: z
    .array(z.object({ ref: z.string(), expected: z.string(), heard: z.string() }))
    .default([]),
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

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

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

/** The whole BSB text, downloaded once. */
async function bsbText(): Promise<string> {
  if (!(await exists(RAW))) await save(RAW, await download(BSB.textUrl));
  return readFile(RAW, "utf8");
}

async function ingestText(files: Files) {
  const { bookName, bookCode, chapter } = files.source;
  const verses = parseBsbChapter(await bsbText(), bookName, bookCode, chapter);
  await saveJson(files.text, { fetchedAt: new Date(), verses });
}

async function ingestAudio(files: Files) {
  const url = BSB.audioBaseUrl + files.source.audioFile;
  await save(files.audio, await download(url));
  await saveJson(files.audioMeta, { fetchedAt: new Date(), url });
}

async function align(files: Files) {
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

/**
 * Writes the translation from Spanish lines typed in the session (see `dump`), with no API call.
 * Saves it even when a verse breaks a rule, and lists those verses.
 */
async function pairs(files: Files, spanishFile: string) {
  const { verses } = await load(TextFile, files.text);
  const glossary = await load(Glossary, "scripts/content/glossary.json");
  const translations = parseSpanish(await readFile(spanishFile, "utf8"), verses);
  await saveJson(files.translation, {
    method: "llm",
    model: TRANSLATOR,
    promptVersion: PROMPT_VERSION,
    verses: translations,
  });
  let broken = 0;
  for (const t of translations) {
    const rules = validateTranslation(verses.find((v) => v.ref === t.ref)!.textEn, t, glossary);
    if (!rules.length) continue;
    broken += 1;
    console.log(`  ${t.ref}: ${rules.join(", ")}`);
  }
  console.log(`${files.ref}: ${translations.length} verses written, ${broken} breaking a rule`);
}

/** Translates with the Claude API. Verses that keep breaking a rule are left out and listed. */
async function translate(files: Files) {
  if (await exists(files.translation))
    throw new Error(`${files.translation} exists. Move it away first to translate again.`);
  const { verses } = await load(TextFile, files.text);
  const glossary = await load(Glossary, "scripts/content/glossary.json");
  const result = await translateVerses(verses, glossary, await claudeTranslator(glossary));
  console.log(`Translation cost: US$${result.costUsd.toFixed(3)} (${result.model})`);
  await saveJson(files.translation, {
    method: "llm",
    // A fallback model may have answered: record the one that did.
    model: result.model || TRANSLATOR,
    promptVersion: PROMPT_VERSION,
    verses: result.translations,
  });
  for (const f of result.failures)
    console.log(`  Not translated ${f.ref}: ${f.problems.join(", ")}`);
  return result;
}

/** Builds the chapter document, failing on any translation that breaks a rule. */
async function build(files: Files): Promise<Chapter> {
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
    _id: `BSB:${files.ref}`,
    versionId: "BSB",
    ref: files.ref,
    title: files.source.titleEs,
    bookTitle: files.source.bookTitleEs,
    audio: {
      url: `/api/audio/${files.source.audioFile}`,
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

async function publish(files: Files) {
  const chapter = await build(files);
  await ensureIndexes();
  await publishChapter(BSB.version, chapter);
  console.log(
    `Published ${chapter._id}: ${chapter.verses.length} verses, ${JSON.stringify(chapter).length} bytes`,
  );
}

/** Number of chapters of a book in the BSB text. */
async function chaptersOf(source: ChapterSource): Promise<number> {
  const prefix = `${source.bookName} `;
  let last = 0;
  for (const line of (await bsbText()).split(/\r?\n/)) {
    if (!line.startsWith(prefix)) continue;
    const chapter = /^(\d+):/.exec(line.slice(prefix.length));
    if (chapter) last = Math.max(last, Number(chapter[1]));
  }
  return last;
}

/**
 * Every step for each chapter, skipping the ones already done, then a report of what a person
 * should check. A chapter with any problem is not published.
 */
async function book(code: string, range?: string) {
  const first = chapterSource(`${code}.1`);
  if (!first) throw new Error(`Unknown book ${code}`);
  const total = await chaptersOf(first);
  const [from, to = from] = range ? range.split("-").map(Number) : [1, total];
  const report = [`# ${first.bookTitleEs} ${from}-${to}`, ""];
  let cost = 0;
  for (let n = from; n <= to; n++) {
    const files = paths(`${code}.${n}`);
    console.log(`\n## ${files.ref}`);
    try {
      if (!(await exists(files.text))) await ingestText(files);
      if (!(await exists(files.audio))) await ingestAudio(files);
      if (!(await exists(files.align))) await align(files);
      if (!(await exists(files.translation))) {
        const result = await translate(files);
        cost += result.costUsd;
        if (result.failures.length) {
          const refs = result.failures.map((f) => f.ref).join(", ");
          report.push(`- ${files.ref}: not published, translate by hand: ${refs}`);
          continue;
        }
      }
      const { timings, differences } = await load(AlignFile, files.align);
      const low = timings.filter((t) => t.confidence < 0.8).map((t) => t.ref);
      const joined = timings
        .filter((t, i) => i > 0 && t.startMs === timings[i - 1].endMs)
        .map((t) => t.ref);
      await publish(files);
      report.push(
        `- ${files.ref}: published. Low confidence: ${low.join(", ") || "none"}. ` +
          `No pause before: ${joined.join(", ") || "none"}. Words heard differently: ${differences.length}.`,
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      report.push(`- ${files.ref}: stopped. ${reason}`);
    }
  }
  report.push("", `Translation cost of this run: US$${cost.toFixed(2)}`);
  await save(`scripts/content/data/reports/${code}.md`, `${report.join("\n")}\n`);
  console.log(`\n${report.join("\n")}`);
}

// ---- Songs (S-011). Lyrics are copyrighted: they stay in gitignored files and the private DB.

/** LRCLIB asks clients to identify themselves. No personal details. */
const LRCLIB_AGENT = "bible-melody/0.1 (open-source learning app)";

const SongSource = z.object({
  videoId: z.string(),
  videoUrl: z.url(),
  videoTitle: z.string(),
  channelTitle: z.string(),
  fetchedAt: z.coerce.date(),
  lrclib: z.object({
    id: z.number(),
    url: z.url(),
    artistName: z.string(),
    trackName: z.string(),
    duration: z.number(),
  }),
  lines: z.array(
    z.object({ idx: z.number(), startMs: z.number(), endMs: z.number(), textEn: z.string() }),
  ),
});

function songPaths(videoId: string) {
  if (!/^[\w-]{11}$/.test(videoId)) throw new Error(`Not a YouTube video id: ${videoId}`);
  const base = `scripts/content/data/songs/${videoId}`;
  return { videoId, source: `${base}/source.json`, translation: `${base}/translation.json` };
}

/** Lyric lines as the translator's input: one "verse" per line. */
const lineVerses = (s: z.infer<typeof SongSource>) =>
  s.lines.map((l) => ({ ref: `${s.videoId}.${l.idx}`, n: l.idx + 1, textEn: l.textEn }));

async function fetchJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
}

async function songIngest(link: string, lrclibId: string) {
  const videoId = parseYouTubeId(link);
  if (!videoId) throw new Error(`Not a YouTube video link: ${link}`);
  const videoUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const video = z
    .object({ title: z.string(), author_name: z.string() })
    .parse(
      await fetchJson(
        `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(videoUrl)}`,
      ),
    );
  const url = `https://lrclib.net/api/get/${z.coerce.number().int().positive().parse(lrclibId)}`;
  const lyrics = z
    .object({
      id: z.number(),
      artistName: z.string(),
      trackName: z.string(),
      duration: z.number(),
      syncedLyrics: z.string().nullable(),
    })
    .parse(await fetchJson(url, { "User-Agent": LRCLIB_AGENT }));
  if (!lyrics.syncedLyrics) throw new Error(`LRCLIB ${lyrics.id} has no synced lyrics`);
  const lines = parseLrc(lyrics.syncedLyrics, Math.round(lyrics.duration * 1000));
  const files = songPaths(videoId);
  await saveJson(files.source, {
    videoId,
    videoUrl,
    videoTitle: video.title,
    channelTitle: video.author_name,
    fetchedAt: new Date(),
    lrclib: {
      id: lyrics.id,
      url,
      artistName: lyrics.artistName,
      trackName: lyrics.trackName,
      duration: lyrics.duration,
    },
    lines,
  });
  console.log(`${lyrics.artistName} - ${lyrics.trackName}: ${lines.length} lines (${videoId})`);
}

async function songTranslate(videoId: string) {
  const files = songPaths(videoId);
  if (await exists(files.translation))
    throw new Error(`${files.translation} exists. Move it away first to translate again.`);
  const source = await load(SongSource, files.source);
  const glossary = await load(Glossary, "scripts/content/glossary.json");
  const { unique, spread } = repeatsOnce(lineVerses(source));
  const result = await translateVerses(unique, glossary, await claudeTranslator(glossary));
  const translations = spread(result.translations);
  console.log(`Translation cost: US$${result.costUsd.toFixed(3)} (${result.model})`);
  await saveJson(files.translation, {
    method: "llm",
    model: result.model || TRANSLATOR,
    promptVersion: PROMPT_VERSION,
    verses: translations,
  });
  for (const f of result.failures)
    console.log(`  Not translated ${f.ref}: ${f.problems.join(", ")}`);
}

async function buildSong(videoId: string): Promise<Song> {
  const files = songPaths(videoId);
  const source = await load(SongSource, files.source);
  const { verses: translated, ...origin } = await load(TranslationFile, files.translation);
  const glossary = await load(Glossary, "scripts/content/glossary.json");
  const problems: string[] = [];
  const lines = lineVerses(source).map((verse, i) => {
    const t = translated.find((x) => x.ref === verse.ref);
    for (const p of problemsOf(verse, t, glossary)) problems.push(`${verse.ref}: ${p}`);
    const { idx, startMs, endMs, textEn } = source.lines[i];
    return {
      idx,
      startMs,
      endMs,
      textEn,
      textEs: t?.textEs ?? "",
      phrasePairs: t?.phrasePairs ?? [],
      translation: { ...origin, reviewed: false },
    };
  });
  if (problems.length) throw new Error(`Song not publishable:\n  ${problems.join("\n  ")}`);
  return Song.parse({
    _id: videoId,
    youtubeVideoId: videoId,
    title: source.lrclib.trackName,
    artist: source.lrclib.artistName,
    channelTitle: source.channelTitle,
    offsetMs: 0,
    lines,
    lyrics: {
      source: "lrclib",
      lrclibId: source.lrclib.id,
      url: source.lrclib.url,
      fetchedAt: source.fetchedAt,
      license: "Copyrighted by its authors and publishers. Personal study use only.",
    },
    video: { url: source.videoUrl, title: source.videoTitle, fetchedAt: source.fetchedAt },
  });
}

const songSteps: Record<string, (videoId: string) => Promise<unknown>> = {
  "song-translate": songTranslate,
  "song-check": async (id) => console.log(`Valid: ${(await buildSong(id)).lines.length} lines`),
  "song-publish": async (id) => {
    const song = await buildSong(id);
    await ensureIndexes();
    await publishSong(song);
    console.log(
      `Published ${song.title}: ${song.lines.length} lines, ${JSON.stringify(song).length} bytes`,
    );
  },
};

const steps: Record<string, (files: Files) => Promise<unknown>> = {
  "ingest-text": ingestText,
  "ingest-audio": ingestAudio,
  align,
  translate,
  dump: async (files) =>
    process.stdout.write(formatDump((await load(TextFile, files.text)).verses)),
  check: async (files) => console.log(`Valid: ${(await build(files)).verses.length} verses`),
  publish,
};
const [command, target, range] = process.argv.slice(2);
if (command === "book" && target) await book(target, range);
else if (command === "song-ingest" && target && range) await songIngest(target, range);
else if (command === "pairs" && target && range) await pairs(paths(target), range);
else if (songSteps[command] && target) await songSteps[command](target);
else if (steps[command] && target) await steps[command](paths(target));
else
  throw new Error(
    `Usage: pnpm content <${Object.keys(steps).join("|")}> JHN.1, or pnpm content book JHN [1-21]`,
  );
await closeDb();
