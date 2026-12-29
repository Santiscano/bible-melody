"use client";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { es } from "@/i18n/es";
import { keepMatching, lyricLines } from "@/lib/tap-sync";
import { useUnsavedWarning } from "@/lib/use-unsaved-warning";
import { parseYouTubeId } from "@/lib/youtube";
import type { PastedOrigin } from "@/schemas/content";
import type {
  CheckPastedSongResult,
  PastedField,
  PastedSongDetails,
  PastedSongInput,
  SavePastedSongResult,
} from "@/schemas/songs";
import { LyricsSync, type LyricsSyncHandle } from "./LyricsSync";
import { PasteNotice, type Refusal } from "./PasteNotice";
import { PasteSongDetails, type PasteValues } from "./PasteSongDetails";

type Props = {
  check: (input: PastedSongDetails) => Promise<CheckPastedSongResult>;
  save: (input: PastedSongInput) => Promise<SavePastedSongResult>;
  initialYoutubeUrl?: string;
  /** Shown above the details step only: the sync screen needs the room. */
  heading?: ReactNode;
};

type State = {
  step: "details" | "sync" | "saved";
  values: PasteValues;
  /** What the times belong to. */
  videoId: string;
  lines: string[];
  starts: number[];
  /** Of this video, as last reported by the player; 0 = not known yet. */
  durationMs: number;
  errors: PastedField[];
  refusal: Refusal | null;
  busy: boolean;
};

const emptyState = (youtubeUrl: string): State => ({
  step: "details",
  values: {
    youtubeUrl,
    title: "",
    artist: "",
    lyrics: "",
    originKind: "",
    originDetail: "",
    originUrl: "",
  },
  videoId: "",
  lines: [],
  starts: [],
  durationMs: 0,
  errors: [],
  refusal: null,
  busy: false,
});

/** The typed values as the actions take them; the server is the one that validates. */
function toDetails(values: PasteValues): PastedSongDetails {
  const { youtubeUrl, title, artist, lyrics, originKind: kind, originDetail: detail } = values;
  const origin =
    kind === "officialSite"
      ? { kind, detail, url: values.originUrl }
      : kind === "booklet" || (kind === "byEar" && detail.trim())
        ? { kind, detail }
        : { kind: kind || undefined };
  return { youtubeUrl, title, artist, lyrics, origin: origin as PastedOrigin };
}

/** Paste the lyrics, tap the time of each line, save (S-046). Nothing is kept outside this state. */
export function PasteSongFlow({ check, save, initialYoutubeUrl = "", heading }: Props) {
  const router = useRouter();
  const [state, setState] = useState<State>(() => emptyState(initialYoutubeUrl));
  const sync = useRef<LyricsSyncHandle>(null);
  /** Changes when the page is hidden: an answer that arrives later is dropped. */
  const visit = useRef(0);
  const update = (change: Partial<State>) => setState((old) => ({ ...old, ...change }));

  // Next.js keeps left pages hidden instead of unmounting them: the lyrics must not come back.
  useLayoutEffect(
    () => () => {
      visit.current += 1;
      setState(emptyState(initialYoutubeUrl));
    },
    [initialYoutubeUrl],
  );

  const dirty =
    state.step !== "saved" && (state.values.lyrics.trim() !== "" || state.starts.length > 0);
  useUnsavedWarning(dirty, () => sync.current?.pause());

  const toEditing = async () => {
    const current = visit.current;
    update({ busy: true, errors: [], refusal: null });
    const result = await check(toDetails(state.values)).catch((): CheckPastedSongResult => ({
      ok: false,
      code: "serverError",
    }));
    if (current !== visit.current) return;
    if (!result.ok)
      return update({
        busy: false,
        refusal: result,
        errors: result.code === "invalidInput" ? result.fields : [],
      });
    const videoId = parseYouTubeId(state.values.youtubeUrl.trim()) ?? result.songId;
    const lines = lyricLines(state.values.lyrics);
    const sameVideo = videoId === state.videoId;
    const starts = sameVideo ? keepMatching(state.starts, state.lines, lines) : [];
    const durationMs = sameVideo ? state.durationMs : 0;
    update({ busy: false, step: "sync", videoId, lines, starts, durationMs });
  };

  const submit = async (durationMs: number) => {
    const missing = state.lines.length - state.starts.length;
    if (missing > 0) return update({ refusal: { ok: false, code: "missingTimes", missing } });
    const current = visit.current;
    update({ busy: true, refusal: null });
    const result = await save({
      ...toDetails(state.values),
      startsMs: state.starts,
      durationMs,
    }).catch((): SavePastedSongResult => ({ ok: false, code: "serverError" }));
    if (current !== visit.current) return;
    if (result.ok) {
      setState({ ...emptyState(""), step: "saved" });
      // Replace: Back from the progress page must not return to an emptied screen.
      router.replace(`/songs/new/${result.songId}`);
      return;
    }
    update({
      busy: false,
      refusal: result,
      ...(result.code === "invalidInput" && { step: "details", errors: result.fields }),
    });
  };

  if (state.step === "saved")
    return (
      <p role="status" className="px-6 py-20 text-center text-olive">
        {es.paste.saved}
      </p>
    );

  if (state.step === "sync")
    return (
      <LyricsSync
        ref={sync}
        videoId={state.videoId}
        lines={state.lines}
        starts={state.starts}
        knownDurationMs={state.durationMs}
        busy={state.busy}
        notice={state.refusal && <PasteNotice refusal={state.refusal} />}
        onStarts={(starts, durationMs) => update({ starts, durationMs, refusal: null })}
        onEdit={() => update({ step: "details", refusal: null })}
        onSave={(durationMs) => void submit(durationMs)}
      />
    );

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-8 lg:px-0">
      {heading}
      <PasteSongDetails
        values={state.values}
        errors={state.errors}
        busy={state.busy}
        onChange={(change) => setState((old) => ({ ...old, values: { ...old.values, ...change } }))}
        onSubmit={() => void toEditing()}
        notice={
          state.refusal &&
          state.refusal.code !== "invalidInput" && <PasteNotice refusal={state.refusal} />
        }
      />
    </div>
  );
}
