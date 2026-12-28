"use server";
import type { SaveOffsetInput, SaveOffsetResult } from "@/schemas/content";
import type { MineLyricInput, MineResult } from "@/schemas/learning";
import { requireActionUser } from "@/server/auth/session";
import { mineLyric } from "@/server/services/learning";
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

export async function mineLyricAction(input: MineLyricInput): Promise<MineResult> {
  const auth = await requireActionUser();
  if (!auth.ok) return { ok: false, code: "unauthenticated" };
  try {
    return await mineLyric(input, new Date());
  } catch (error) {
    // The name only: a message could quote lyrics.
    console.error(`mineLyric failed: ${(error as Error)?.name ?? "Error"}`);
    return { ok: false, code: "server_error" };
  }
}
