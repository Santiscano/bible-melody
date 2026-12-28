"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { es } from "@/i18n/es";
import type { SongProgress } from "@/schemas/songs";

type RetryResult = { ok: true; progress: SongProgress } | { ok: false; code: string };
type Retry = (songId: string) => Promise<RetryResult>;
type Props = {
  progress: SongProgress;
  /** The owner sent a song that was already there (AC7). */
  existing?: boolean;
  retryAction: Retry;
  retryTranslationAction: Retry;
};

const POLL_MS = 3_000;
const GIVE_UP_MS = 10 * 60_000;

const button =
  "inline-flex min-h-12 items-center rounded-full bg-lamp px-6 text-lg font-semibold text-night hover:brightness-95 disabled:opacity-50";
const linkButton = `${button} no-underline`;

export function SongProgressView({
  progress: fromServer,
  existing,
  retryAction,
  retryTranslationAction,
}: Props) {
  const { refresh } = useRouter();
  // An answer to a retry shows until the server sends a newer state.
  const [local, setLocal] = useState<{ from: SongProgress; value: SongProgress } | null>(null);
  const progress = local && local.from === fromServer ? local.value : fromServer;
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [gaveUp, setGaveUp] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const running = progress.step === "fetching" || progress.step === "translating";
  useEffect(() => {
    if (!running) return;
    const poll = setInterval(() => refresh(), POLL_MS);
    const cap = setTimeout(() => {
      clearInterval(poll);
      setGaveUp(true);
    }, GIVE_UP_MS);
    return () => {
      clearInterval(poll);
      clearTimeout(cap);
      setGaveUp(false);
    };
  }, [running, refresh]);

  const retryAfter = progress.step === "waiting" ? progress.retryAfter : undefined;
  useEffect(() => {
    if (!retryAfter) return;
    // A new retryAfter is compared with the time it arrived, not the time of mount.
    // Only re-enables the button; it never asks for an attempt.
    const wait = Math.max(0, Date.parse(retryAfter) - Date.now());
    const timer = setTimeout(() => setNow(Date.now()), wait);
    return () => clearTimeout(timer);
  }, [retryAfter]);

  async function ask(action: Retry, songId: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const result = await action(songId);
      if (result.ok) setLocal({ from: fromServer, value: result.progress });
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  if (progress.step === "notFound") {
    return (
      <div className="mt-6">
        <p className="text-lg font-semibold">{es.songsAdd.notFound}</p>
        <Link href="/songs/new" className={`${linkButton} mt-4`}>
          {es.songsAdd.addOne}
        </Link>
      </div>
    );
  }

  const headline =
    progress.step === "failed"
      ? es.songsAdd.failures[progress.reason]
      : es.songsAdd.steps[progress.step];
  const retryBlocked = retryAfter !== undefined && Date.parse(retryAfter) > now;

  return (
    <div className="mt-6 space-y-4">
      {existing && <p className="text-olive">{es.songsAdd.alreadyAdded}</p>}

      <div
        role="status"
        aria-live="polite"
        className="flex items-start gap-3 rounded-2xl bg-mist p-4"
      >
        <span
          aria-hidden="true"
          className={`mt-2 size-3 shrink-0 rounded-full ${
            running ? "bg-lamp motion-safe:animate-pulse" : "bg-ink"
          }`}
        />
        <div className="space-y-1">
          <p className="font-reading text-2xl font-semibold">{headline}</p>
          {progress.step === "failed" && progress.candidateIds && (
            <p className="text-olive">{es.songsAdd.candidates(progress.candidateIds)}</p>
          )}
          {progress.step === "waiting" && (
            <>
              <p data-testid="waiting-reason" className="text-olive">
                {progress.reason
                  ? es.songsAdd.waitingReasons[progress.reason]
                  : progress.translatorConfigured
                    ? es.songsAdd.waitingReasons.generic
                    : es.songsAdd.waitingReasons.noTranslator}
              </p>
              {retryAfter && (
                <p className="text-sm text-olive" suppressHydrationWarning>
                  {es.songsAdd.retryAfter(
                    new Date(retryAfter).toLocaleTimeString("es", {
                      hour: "2-digit",
                      minute: "2-digit",
                    }),
                  )}
                </p>
              )}
            </>
          )}
        </div>
      </div>

      {failed && (
        <p role="alert" className="font-semibold">
          {es.songsAdd.serverError}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {progress.step === "published" && (
          <Link href={progress.href} className={linkButton}>
            {es.songsAdd.open}
          </Link>
        )}
        {progress.step === "failed" &&
          (progress.reason === "lyricsNotFound" || progress.reason === "lyricsAmbiguous") && (
            <Link href={`/songs/new?v=${progress.songId}`} className={linkButton}>
              {es.songsAdd.otherId}
            </Link>
          )}
        {progress.step === "failed" && progress.canRetry && (
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={() => ask(retryAction, progress.songId)}
          >
            {es.songsAdd.retry}
          </button>
        )}
        {progress.step === "waiting" && progress.translatorConfigured && (
          <button
            type="button"
            className={button}
            disabled={busy || retryBlocked}
            onClick={() => ask(retryTranslationAction, progress.songId)}
          >
            {es.songsAdd.retryTranslation}
          </button>
        )}
        {running && gaveUp && (
          <>
            <p className="w-full text-olive">{es.songsAdd.stillWorking}</p>
            <button type="button" className={button} onClick={() => refresh()}>
              {es.songsAdd.refresh}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
