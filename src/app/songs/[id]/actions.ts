"use server";
import type { SaveOffsetInput, SaveOffsetResult } from "@/schemas/content";
import { saveSongOffset } from "@/server/services/songs";

export async function saveSongOffsetAction(input: SaveOffsetInput): Promise<SaveOffsetResult> {
  try {
    return await saveSongOffset(input);
  } catch (error) {
    console.error("saveSongOffset failed", error);
    return { ok: false, code: "server_error" };
  }
}
