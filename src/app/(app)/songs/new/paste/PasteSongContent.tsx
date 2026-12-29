import { connection } from "next/server";
import { PasteSongFlow } from "@/components/songs/PasteSongFlow";
import { SongsAddUnavailable } from "@/components/songs/SongsAddUnavailable";
import { es } from "@/i18n/es";
import { VideoId } from "@/schemas/songs";
import { requirePageUser } from "@/server/auth/session";
import { getSongsAddAccess } from "@/server/auth/songs-add-gate";
import { checkPastedSongAction, savePastedSongAction } from "./actions";

export type PasteSongContentProps = {
  searchParams: Promise<{ v?: string }>;
};

export async function PasteSongContent({ searchParams }: PasteSongContentProps) {
  await connection();
  await requirePageUser();
  const enabled = (await getSongsAddAccess()) === "admin";
  const { v } = await searchParams;
  const video = VideoId.safeParse(v);
  const title = (
    <h1 className="font-reading text-3xl font-semibold sm:text-4xl">{es.paste.title}</h1>
  );
  if (!enabled)
    return (
      <div className="mx-auto w-full max-w-xl px-4 py-8 lg:px-0">
        {title}
        <SongsAddUnavailable />
      </div>
    );
  return (
    <PasteSongFlow
      key={video.success ? video.data : ""}
      heading={title}
      check={checkPastedSongAction}
      save={savePastedSongAction}
      initialYoutubeUrl={
        video.success ? `https://www.youtube.com/watch?v=${video.data}` : undefined
      }
    />
  );
}
