import { logListeningAction } from "@/app/(app)/progress/actions";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { SongPlayer } from "@/components/songs/SongPlayer";
import { requirePageUser } from "@/server/auth/session";
import { getSongView } from "@/server/services/songs";
import { mineLyricAction, saveSongOffsetAction } from "./actions";

export default async function SongPage({ params }: PageProps<"/songs/[id]">) {
  await connection();
  const user = await requirePageUser();
  const { id } = await params;
  const song = await getSongView(id);
  if (!song) notFound();
  return (
    <SongPlayer
      key={song.id}
      song={song}
      saveOffset={saveSongOffsetAction}
      mineLyric={mineLyricAction}
      logListening={logListeningAction}
      editHref={user.role === "admin" ? `/songs/${id}/edit` : undefined}
    />
  );
}
