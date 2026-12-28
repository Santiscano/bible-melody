import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Reader } from "@/components/player/Reader";
import { logListeningAction } from "@/app/(app)/progress/actions";
import { requirePageUser } from "@/server/auth/session";
import { getChapterView } from "@/server/services/content";
import { mineVerseAction } from "./actions";

export default async function ReadPage({ params }: PageProps<"/read/[version]/[chapter]">) {
  await connection();
  const user = await requirePageUser();
  const { version, chapter } = await params;
  const view = await getChapterView(`${version}:${chapter}`);
  if (!view) notFound();
  return (
    <Reader
      key={view.id}
      chapter={view}
      mineVerse={mineVerseAction}
      logListening={logListeningAction}
      editHref={user.role === "admin" ? `/read/${version}/${chapter}/edit` : undefined}
    />
  );
}
