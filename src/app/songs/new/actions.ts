"use server";
import { redirect } from "next/navigation";
import { after } from "next/server";
import type { AddSongFormState } from "@/schemas/songs";
import { addSongFromForm } from "@/server/services/songs/browser";

/**
 * Adds a song from the form. Success redirects to its progress page (`?existing=1` when it was
 * already there); a failure comes back as the form's state. The gate is checked first, inside.
 */
export async function addSongAction(
  _previous: AddSongFormState,
  formData: FormData,
): Promise<AddSongFormState> {
  const result = await addSongFromForm(formData, { schedule: (task) => after(task) });
  if (!result.ok)
    return {
      ok: false,
      code: result.code,
      ...(result.fields && { fields: result.fields }),
      ...(result.values && { values: result.values }),
    };
  // Outside any try: redirect() works by throwing.
  redirect(`/songs/new/${result.songId}${result.started ? "" : "?existing=1"}`);
}
