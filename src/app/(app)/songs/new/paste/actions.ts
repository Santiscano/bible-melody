"use server";
import { after } from "next/server";
import type { CheckPastedSongResult, SavePastedSongResult } from "@/schemas/songs";
import { checkPastedSong, savePastedSong } from "@/server/services/songs/pasted";

/** Validates the details and looks for a duplicate. The gate is checked first, inside. */
export async function checkPastedSongAction(input: unknown): Promise<CheckPastedSongResult> {
  return checkPastedSong(input);
}

/** Stores a pasted song and starts its translation. The gate is checked first, inside. */
export async function savePastedSongAction(input: unknown): Promise<SavePastedSongResult> {
  return savePastedSong(input, { schedule: (task) => after(task) });
}
