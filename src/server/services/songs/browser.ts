import "server-only";
import {
  echoFormText,
  toAddSongInput,
  VideoId,
  type AddSongField,
  type AddSongInput,
  type SongRetryResult,
} from "@/schemas/songs";
import { getSongsAddAccess } from "../../auth/songs-add-gate";
import { findRetryRequest } from "../../repositories/song-ingestions";
import { requestTranslation } from "./auto-translation";
import { getIngestionStatus, startIngestion, STALE_AFTER_MS } from "./ingestion";
import { getSongProgress, progressOf, retryableReason } from "./progress";

type Scheduler = (task: () => Promise<void>) => void;

export type AddSongFromFormResult =
  | { ok: true; songId: string; started: boolean }
  | {
      ok: false;
      code: "unauthenticated" | "forbidden" | "invalidInput" | "serverError";
      fields?: AddSongField[];
      values?: Record<string, string>;
    };

const FORM_KEYS = ["youtubeUrl", "lrclib", "title", "artist", "offsetMs"] as const;

/** Only the error's name is logged: its message may quote a provider body or a connection string. */
const logFailure = (where: string, error: unknown) =>
  console.error(`[songs-browser] ${where} failed: ${(error as Error)?.name ?? "Error"}`);

/**
 * The browser form of `POST /api/songs`: same validation (`AddSongInput`), same service. The gate
 * is checked first: without the admin role nothing is parsed, read, written or fetched.
 */
export async function addSongFromForm(
  formData: FormData,
  { schedule }: { schedule: Scheduler },
): Promise<AddSongFromFormResult> {
  const access = await getSongsAddAccess();
  if (access !== "admin") return { ok: false, code: access };
  try {
    const raw: Record<string, unknown> = {};
    for (const key of FORM_KEYS) raw[key] = formData.get(key);
    const parsed = toAddSongInput(raw);
    if (!parsed.ok) {
      const values: Record<string, string> = {};
      for (const key of FORM_KEYS) {
        const value = raw[key];
        values[key] = echoFormText(value);
      }
      return { ok: false, code: "invalidInput", fields: parsed.fields, values };
    }
    const { songId, started } = await startIngestion(parsed.input, { schedule });
    return { ok: true, songId, started };
  } catch (error) {
    logFailure("add", error);
    return { ok: false, code: "serverError" };
  }
}

/**
 * Restarts a failed (or interrupted) song with the request stored for it. Only what the API would
 * restart moves: `startIngestion` keeps the rules.
 */
export async function retrySong(
  songId: string,
  { schedule }: { schedule: Scheduler },
): Promise<SongRetryResult> {
  const access = await getSongsAddAccess();
  if (access !== "admin") return { ok: false, code: access };
  try {
    if (!VideoId.safeParse(songId).success) return { ok: false, code: "notFound" };
    const current = await getIngestionStatus(songId);
    if (!current) return { ok: false, code: "notFound" };
    if (current.status === "published") return { ok: false, code: "notAllowed" };
    // Same rule as the page: a missing LRCLIB entry is not retried as is (no LRCLIB call spent).
    if (current.status === "failed" && retryableReason(current.reason)?.canRetry === false)
      return { ok: false, code: "notAllowed" };
    const now = new Date();
    const request = await findRetryRequest(songId, new Date(now.getTime() - STALE_AFTER_MS));
    if (!request) return { ok: false, code: "notAllowed" };
    const input: AddSongInput = {
      youtubeUrl: `https://www.youtube.com/watch?v=${songId}`,
      ...(request.lrclibId !== undefined && { lrclibId: request.lrclibId }),
      ...(request.title !== undefined && { title: request.title }),
      ...(request.artist !== undefined && { artist: request.artist }),
      ...(request.offsetMs !== undefined && { offsetMs: request.offsetMs }),
    };
    await startIngestion(input, { schedule, now });
    return { ok: true, progress: await getSongProgress(songId) };
  } catch (error) {
    logFailure("retry", error);
    return { ok: false, code: "serverError" };
  }
}

/** One new automatic translation attempt, as `POST /api/songs/[id]/translation` does it. */
export async function retrySongTranslation(
  songId: string,
  { schedule }: { schedule: Scheduler },
): Promise<SongRetryResult> {
  const access = await getSongsAddAccess();
  if (access !== "admin") return { ok: false, code: access };
  try {
    if (!VideoId.safeParse(songId).success) return { ok: false, code: "notFound" };
    const result = await requestTranslation(songId, { schedule });
    if (result.kind === "notFound") return { ok: false, code: "notFound" };
    if (result.kind === "notConfigured") return { ok: false, code: "notAllowed" };
    return { ok: true, progress: progressOf(result.answer, true) };
  } catch (error) {
    logFailure("translation", error);
    return { ok: false, code: "serverError" };
  }
}
