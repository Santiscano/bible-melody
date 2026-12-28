"use server";
import { revalidatePath } from "next/cache";
import type {
  CorrectionResult,
  SaveTimingInput,
  SaveTranslationInput,
} from "@/schemas/corrections";
import { requireActionUser } from "@/server/auth/session";
import { saveVerseTiming, saveVerseTranslation } from "@/server/services/corrections";

export async function saveVerseTimingAction(input: SaveTimingInput): Promise<CorrectionResult> {
  const auth = await requireActionUser("admin");
  if (!auth.ok) return { ok: false, code: auth.code };
  try {
    const result = await saveVerseTiming(input);
    // The Reader the owner came from must not come back with the old times.
    if (result.ok) revalidatePath("/(app)/read/[version]/[chapter]", "page");
    return result;
  } catch (error) {
    console.error("saveVerseTiming failed", error);
    return { ok: false, code: "server_error" };
  }
}

export async function saveVerseTranslationAction(
  input: SaveTranslationInput,
): Promise<CorrectionResult> {
  const auth = await requireActionUser("admin");
  if (!auth.ok) return { ok: false, code: auth.code };
  try {
    const result = await saveVerseTranslation(input, new Date());
    if (result.ok) revalidatePath("/(app)/read/[version]/[chapter]", "page");
    return result;
  } catch (error) {
    console.error("saveVerseTranslation failed", error);
    return { ok: false, code: "server_error" };
  }
}
