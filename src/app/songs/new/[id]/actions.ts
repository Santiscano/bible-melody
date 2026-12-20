"use server";
import { after } from "next/server";
import type { SongRetryResult } from "@/schemas/songs";
import { retrySong, retrySongTranslation } from "@/server/services/songs/browser";

/** Starts a failed song again with its stored request. The gate is checked first, inside. */
export async function retrySongAction(songId: string): Promise<SongRetryResult> {
  return retrySong(String(songId), { schedule: (task) => after(task) });
}

/** One new translation attempt for a waiting song. One call per click; never loops. */
export async function retryTranslationAction(songId: string): Promise<SongRetryResult> {
  return retrySongTranslation(String(songId), { schedule: (task) => after(task) });
}
