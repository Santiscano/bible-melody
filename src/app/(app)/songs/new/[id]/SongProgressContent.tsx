import { connection } from "next/server";
import { SongProgressView } from "@/components/songs/SongProgressView";
import { SongsAddUnavailable } from "@/components/songs/SongsAddUnavailable";
import { es } from "@/i18n/es";
import { requirePageUser } from "@/server/auth/session";
import { getSongsAddAccess } from "@/server/auth/songs-add-gate";
import { getSongProgress } from "@/server/services/songs/progress";
import { retrySongAction, retryTranslationAction } from "./actions";

export type SongProgressContentProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ existing?: string }>;
};

export async function SongProgressContent({ params, searchParams }: SongProgressContentProps) {
  await connection();
  await requirePageUser();
  const enabled = (await getSongsAddAccess()) === "admin";
  const { id } = await params;
  const { existing } = await searchParams;
  const progress = enabled ? await getSongProgress(id) : null;
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-8 lg:px-0">
      <h1 className="font-reading text-3xl font-semibold sm:text-4xl">{es.songsAdd.title}</h1>
      {progress ? (
        <SongProgressView
          progress={progress}
          existing={existing === "1"}
          retryAction={retrySongAction}
          retryTranslationAction={retryTranslationAction}
        />
      ) : (
        <SongsAddUnavailable />
      )}
    </div>
  );
}
