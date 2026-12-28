import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CorrectionEditor } from "@/components/edit/CorrectionEditor";
import { requirePageUser } from "@/server/auth/session";
import { getSongEdit } from "@/server/services/corrections";
import { saveLyricTranslationAction } from "./actions";

export default async function EditSongPage({ params }: PageProps<"/songs/[id]/edit">) {
  await connection();
  const user = await requirePageUser();
  if (user.role !== "admin") notFound();
  const { id } = await params;
  const view = await getSongEdit(id);
  if (!view) notFound();
  return (
    <CorrectionEditor
      key={view.id}
      view={view}
      backHref={`/songs/${id}`}
      saveTranslation={saveLyricTranslationAction}
    />
  );
}
