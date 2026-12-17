"use server";
import type { MineResult, MineVerseInput } from "@/schemas/learning";
import { mineVerse } from "@/server/services/learning";

export async function mineVerseAction(input: MineVerseInput): Promise<MineResult> {
  try {
    return await mineVerse(input, new Date());
  } catch (error) {
    console.error("mineVerse failed", error);
    return { ok: false, code: "server_error" };
  }
}
