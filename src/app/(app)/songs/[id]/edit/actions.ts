"use server";
import { revalidatePath } from "next/cache";
import type { CorrectionResult, SaveTranslationInput } from "@/schemas/corrections";
import { requireActionUser } from "@/server/auth/session";
import { saveLyricTranslation } from "@/server/services/corrections";

export async function saveLyricTranslationAction(
  input: SaveTranslationInput,
): Promise<CorrectionResult> {
  const auth = await requireActionUser("admin");
  if (!auth.ok) return { ok: false, code: auth.code };
  try {
    const result = await saveLyricTranslation(input, new Date());
    if (result.ok) revalidatePath("/(app)/songs/[id]", "page");
    return result;
  } catch (error) {
    // The name only: a message could quote lyrics.
    console.error(`saveLyricTranslation failed: ${(error as Error)?.name ?? "Error"}`);
    return { ok: false, code: "server_error" };
  }
}
