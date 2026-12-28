"use server";
import { requireActionUser } from "@/server/auth/session";
import { logListening } from "@/server/services/progress";

/** Milliseconds of sound just played. A statistic: the page does not show a failure. */
export async function logListeningAction(
  ms: number,
): Promise<{ ok: boolean; code?: "unauthenticated" }> {
  const auth = await requireActionUser();
  if (!auth.ok) return { ok: false, code: "unauthenticated" };
  try {
    return { ok: await logListening(ms, new Date()) };
  } catch (error) {
    console.error("logListening failed", error);
    return { ok: false };
  }
}
