import { notFound } from "next/navigation";
import { connection } from "next/server";
import { CorrectionEditor } from "@/components/edit/CorrectionEditor";
import { requirePageUser } from "@/server/auth/session";
import { getChapterEdit } from "@/server/services/corrections";
import { saveVerseTimingAction, saveVerseTranslationAction } from "./actions";

export default async function EditChapterPage({
  params,
}: PageProps<"/read/[version]/[chapter]/edit">) {
  await connection();
  const user = await requirePageUser();
  if (user.role !== "admin") notFound();
  const { version, chapter } = await params;
  const view = await getChapterEdit(`${version}:${chapter}`);
  if (!view) notFound();
  return (
    <CorrectionEditor
      key={view.id}
      view={view}
      backHref={`/read/${version}/${chapter}`}
      saveTranslation={saveVerseTranslationAction}
      saveTiming={saveVerseTimingAction}
    />
  );
}
