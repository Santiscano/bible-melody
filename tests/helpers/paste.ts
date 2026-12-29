// S-046 T1: the contract T2-T8 build to, as typed lazy loaders (same idea as `gemini-fake.ts`):
// a module that does not exist yet fails only the tests that need it. INVENTED lyrics only.
import type { ComponentType } from "react";
import type { SongProgress } from "@/schemas/songs";

export type Origin =
  | { kind: "officialSite"; detail: string; url: string }
  | { kind: "booklet"; detail: string }
  | { kind: "byEar"; detail?: string };
export type Details = {
  youtubeUrl: string;
  title: string;
  artist: string;
  lyrics: string;
  origin: Origin;
};
export type Input = Details & { startsMs: number[]; durationMs: number };
export type Field =
  "youtubeUrl" | "title" | "artist" | "lyrics" | "originKind" | "originDetail" | "originUrl";
type Refusal =
  | { ok: false; code: "unauthenticated" | "forbidden" | "serverError" }
  | { ok: false; code: "invalidInput"; fields: Field[] }
  | { ok: false; code: "duplicate"; progress: SongProgress };
export type CheckResult = { ok: true; songId: string } | Refusal;
export type SaveResult =
  | CheckResult
  | { ok: false; code: "missingTimes"; missing: number }
  | { ok: false; code: "badTimes" | "videoUnavailable" };

export const LICENSE = "Copyrighted by its authors and publishers. Personal study use only.";
export const SITE: Origin = {
  kind: "officialSite",
  detail: "Invented Band official site",
  url: "https://band.example.test/songs/harbor",
};
export const BOOKLET: Origin = { kind: "booklet", detail: "Invented album, 2nd edition" };
export const BY_EAR: Origin = { kind: "byEar" };

const load = <T>(path: string) => import(/* @vite-ignore */ path) as Promise<T>;

export const loadTapSync = () =>
  load<{
    lyricLines(text: string): string[];
    tap(starts: number[], lineCount: number, timeMs: number, durationMs: number): number[];
    redoFrom(starts: number[], index: number): number[];
    rewindTo(startMs: number): number;
    keepMatching(starts: number[], oldLines: string[], newLines: string[]): number[];
    timedLines(
      lines: string[],
      starts: number[],
      durationMs: number,
    ): { idx: number; startMs: number; endMs: number; textEn: string }[];
  }>("@/lib/tap-sync");

export const loadPasteActions = () =>
  load<{
    checkPastedSongAction(input: unknown): Promise<CheckResult>;
    savePastedSongAction(input: unknown): Promise<SaveResult>;
  }>("@/app/(app)/songs/new/paste/actions");

export type FlowProps = {
  check: (input: Details) => Promise<CheckResult>;
  save: (input: Input) => Promise<SaveResult>;
  initialYoutubeUrl?: string;
};
export const loadFlow = () =>
  load<{ PasteSongFlow: ComponentType<FlowProps> }>("@/components/songs/PasteSongFlow");

export const loadWarning = () =>
  load<{ useUnsavedWarning(dirty: boolean, onWarn: () => void): void }>(
    "@/lib/use-unsaved-warning",
  );

type PageProps = { searchParams: Promise<{ v?: string }> };
export const loadPasteContent = () =>
  load<{ PasteSongContent: (props: PageProps) => Promise<React.ReactElement> }>(
    "@/app/(app)/songs/new/paste/PasteSongContent",
  );
