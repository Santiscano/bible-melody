import Link from "next/link";
import { es } from "@/i18n/es";
import type { SavePastedSongResult } from "@/schemas/songs";

export type Refusal = Exclude<SavePastedSongResult, { ok: true }>;

function message(refusal: Exclude<Refusal, { code: "duplicate" }>): string {
  switch (refusal.code) {
    case "unauthenticated":
      return es.paste.sessionEnded;
    case "forbidden":
      return es.songsAdd.unavailable;
    case "videoUnavailable":
      return es.songsAdd.failures.videoUnavailable;
    case "missingTimes":
      return es.paste.missing(refusal.missing);
    case "badTimes":
      return es.paste.badTimes;
    case "invalidInput":
      return es.paste.checkFields;
    case "serverError":
      return es.songsAdd.serverError;
  }
}

/** Why the server (or the screen) did not go on. Never shows lyrics. */
export function PasteNotice({ refusal }: { refusal: Refusal }) {
  const link = "inline-flex min-h-11 items-center underline underline-offset-4";
  return (
    <div role="alert" className="font-semibold">
      {refusal.code === "duplicate" ? (
        <>
          <p>{es.songsAdd.alreadyAdded}</p>
          <Link
            href={
              refusal.progress.step === "published"
                ? refusal.progress.href
                : refusal.progress.step === "notFound"
                  ? "/songs/new"
                  : `/songs/new/${refusal.progress.songId}`
            }
            className={link}
          >
            {es.songsAdd.open}
          </Link>
        </>
      ) : (
        <p>{message(refusal)}</p>
      )}
      {/* In another tab, so the lyrics and the taps stay here. */}
      {refusal.code === "unauthenticated" && (
        <a href="/login" target="_blank" rel="noreferrer" className={link}>
          {es.login.title}
        </a>
      )}
    </div>
  );
}
