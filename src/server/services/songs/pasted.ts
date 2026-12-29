import "server-only";
import { lyricLines, timedLines } from "@/lib/tap-sync";
import { parseYouTubeId } from "@/lib/youtube";
import {
  PastedSongDetails,
  PastedTimes,
  type CheckPastedSongResult,
  type PastedField,
  type PastedRefusal,
  type SavePastedSongResult,
} from "@/schemas/songs";
import { getSongsAddAccess } from "../../auth/songs-add-gate";
import { savePastedSource } from "../../repositories/song-ingestions";
import { runAutoTranslation } from "./auto-translation";
import { API_TIMEOUT_MS, STALE_AFTER_MS } from "./ingestion";
import { getSongProgress } from "./progress";
import { fetchVideoInfo } from "./sources";

// A song whose lyrics the admin pasted and timed by hand (S-046, ADR-0018). Lyrics never reach a
// log or a result: only ids, reason codes and error names do.

type Scheduler = (task: () => Promise<void>) => void;

const logFailure = (where: string, error: unknown) =>
  console.error(`[songs-paste] ${where} failed: ${(error as Error)?.name ?? "Error"}`);

const ALL_FIELDS: PastedField[] = [
  "youtubeUrl",
  "title",
  "artist",
  "lyrics",
  "originKind",
  "originDetail",
  "originUrl",
];

/** The field an issue of `PastedSongDetails` belongs to; null when the input is not an object. */
function fieldOf([key, sub]: PropertyKey[]): PastedField | null {
  if (key === "origin")
    return sub === "detail" ? "originDetail" : sub === "url" ? "originUrl" : "originKind";
  return ALL_FIELDS.find((field) => field === key) ?? null;
}

function parseDetails(input: unknown) {
  const parsed = PastedSongDetails.safeParse(input);
  if (parsed.success) return { ok: true as const, details: parsed.data };
  const fields = new Set(parsed.error.issues.flatMap((issue) => fieldOf(issue.path) ?? ALL_FIELDS));
  return { ok: false as const, fields: [...fields] };
}

/** One song per video: anything but no song or a failed one is a duplicate (AC8, AC9). */
async function duplicateOf(videoId: string, now: Date): Promise<PastedRefusal | null> {
  const progress = await getSongProgress(videoId, now);
  return progress.step === "notFound" || progress.step === "failed"
    ? null
    : { ok: false, code: "duplicate", progress };
}

/** "Continuar": the same checks as saving, without the times. Stores and requests nothing. */
export async function checkPastedSong(input: unknown): Promise<CheckPastedSongResult> {
  const access = await getSongsAddAccess();
  if (access !== "admin") return { ok: false, code: access };
  try {
    const parsed = parseDetails(input);
    if (!parsed.ok) return { ok: false, code: "invalidInput", fields: parsed.fields };
    const songId = parseYouTubeId(parsed.details.youtubeUrl)!;
    return (await duplicateOf(songId, new Date())) ?? { ok: true, songId };
  } catch (error) {
    logFailure("check", error);
    return { ok: false, code: "serverError" };
  }
}

/**
 * "Guardar": access, input, duplicate and video, in that order, then one atomic write. A refusal
 * stores nothing. The translation runs later through `schedule` (Next's `after`).
 */
export async function savePastedSong(
  input: unknown,
  { schedule }: { schedule: Scheduler },
): Promise<SavePastedSongResult> {
  const access = await getSongsAddAccess();
  if (access !== "admin") return { ok: false, code: access };
  try {
    const parsed = parseDetails(input);
    if (!parsed.ok) return { ok: false, code: "invalidInput", fields: parsed.fields };
    const { youtubeUrl, title, artist, lyrics, origin } = parsed.details;
    const lines = lyricLines(lyrics);

    const { startsMs } = input as { startsMs?: unknown };
    if (Array.isArray(startsMs) && startsMs.length < lines.length)
      return { ok: false, code: "missingTimes", missing: lines.length - startsMs.length };
    const times = PastedTimes.safeParse(input);
    if (!times.success || times.data.startsMs.length !== lines.length)
      return { ok: false, code: "badTimes" };

    const videoId = parseYouTubeId(youtubeUrl)!;
    const now = new Date();
    const duplicate = await duplicateOf(videoId, now);
    if (duplicate) return duplicate;
    const video = await fetchVideoInfo(videoId, { timeoutMs: API_TIMEOUT_MS });
    if (!video) return { ok: false, code: "videoUnavailable" };
    // YouTube may take seconds: the song can be published by another path meanwhile.
    const publishedMeanwhile = await duplicateOf(videoId, now);
    if (publishedMeanwhile) return publishedMeanwhile;

    const source = {
      videoId,
      ...video,
      fetchedAt: now,
      pasted: origin,
      lines: timedLines(lines, times.data.startsMs, times.data.durationMs),
    };
    const attempt = await savePastedSource(
      videoId,
      { title, artist, source },
      now,
      new Date(now.getTime() - STALE_AFTER_MS),
    );
    // Someone else saved it between the check and the write.
    if (attempt === null)
      return (await duplicateOf(videoId, now)) ?? { ok: false, code: "serverError" };
    console.info(`[songs-paste] ${videoId} attempt ${attempt}: pendingTranslation`);
    schedule(() => runAutoTranslation(videoId));
    return { ok: true, songId: videoId };
  } catch (error) {
    logFailure("save", error);
    return { ok: false, code: "serverError" };
  }
}
