import Link from "next/link";
import { connection } from "next/server";
import { AddSongForm } from "@/components/songs/AddSongForm";
import { SongsAddUnavailable } from "@/components/songs/SongsAddUnavailable";
import { es } from "@/i18n/es";
import { VideoId } from "@/schemas/songs";
import { requirePageUser } from "@/server/auth/session";
import { getSongsAddAccess } from "@/server/auth/songs-add-gate";
import { addSongAction } from "./actions";

export type NewSongContentProps = {
  searchParams: Promise<{ v?: string }>;
};

export async function NewSongContent({ searchParams }: NewSongContentProps) {
  await connection();
  await requirePageUser();
  const enabled = (await getSongsAddAccess()) === "admin";
  const { v } = await searchParams;
  const video = VideoId.safeParse(v);
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-8 lg:px-0">
      <h1 className="font-reading text-3xl font-semibold sm:text-4xl">{es.songsAdd.title}</h1>
      {enabled ? (
        <>
          <p className="mt-2 text-olive">{es.songsAdd.intro}</p>
          {/* Remount when the prefilled video changes, so the new value shows. */}
          <AddSongForm
            key={video.success ? video.data : ""}
            action={addSongAction}
            initialYoutubeUrl={
              video.success ? `https://www.youtube.com/watch?v=${video.data}` : undefined
            }
          />
          <Link
            href={video.success ? `/songs/new/paste?v=${video.data}` : "/songs/new/paste"}
            className="mt-4 inline-flex min-h-11 items-center underline underline-offset-4"
          >
            {es.paste.link}
          </Link>
        </>
      ) : (
        <SongsAddUnavailable />
      )}
    </div>
  );
}
