"use server";
import type { SaveOffsetInput, SaveOffsetResult } from "@/schemas/content";
import { requireActionUser } from "@/server/auth/session";
import { saveSongOffset } from "@/server/services/songs";

export async function saveSongOffsetAction(input: SaveOffsetInput): Promise<SaveOffsetResult> {
  const auth = await requireActionUser();
  if (!auth.ok) return { ok: false, code: "unauthenticated" };
  try {
    return await saveSongOffset(input);
  } catch (error) {
    console.error("saveSongOffset failed", error);
    return { ok: false, code: "server_error" };
  }
}
