import { notFound } from "next/navigation";
import { connection } from "next/server";
import { SongPlayer } from "@/components/songs/SongPlayer";
import { getSongView } from "@/server/services/songs";
import { saveSongOffsetAction } from "./actions";

export default async function SongPage({ params }: PageProps<"/songs/[id]">) {
  await connection();
  const { id } = await params;
  const song = await getSongView(id);
  if (!song) notFound();
  return <SongPlayer key={song.id} song={song} saveOffset={saveSongOffsetAction} />;
}
