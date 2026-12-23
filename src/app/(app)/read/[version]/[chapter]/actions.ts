"use server";
import type { MineResult, MineVerseInput } from "@/schemas/learning";
import { requireActionUser } from "@/server/auth/session";
import { mineVerse } from "@/server/services/learning";

export async function mineVerseAction(input: MineVerseInput): Promise<MineResult> {
  const auth = await requireActionUser();
  if (!auth.ok) return { ok: false, code: "unauthenticated" };
  try {
    return await mineVerse(input, new Date());
  } catch (error) {
    console.error("mineVerse failed", error);
    return { ok: false, code: "server_error" };
  }
}
