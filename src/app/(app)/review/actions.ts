"use server";
import type { GradeCardInput, GradeResult } from "@/schemas/learning";
import { requireActionUser } from "@/server/auth/session";
import { gradeCard } from "@/server/services/learning";

export async function gradeCardAction(input: GradeCardInput): Promise<GradeResult> {
  const auth = await requireActionUser();
  if (!auth.ok) return { ok: false, code: "unauthenticated" };
  try {
    return await gradeCard(input, new Date());
  } catch (error) {
    console.error("gradeCard failed", error);
    return { ok: false, code: "server_error" };
  }
}
