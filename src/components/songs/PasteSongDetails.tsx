"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { es } from "@/i18n/es";
import type { PastedOrigin } from "@/schemas/content";
import type { PastedField } from "@/schemas/songs";

export type PasteValues = {
  youtubeUrl: string;
  title: string;
  artist: string;
  lyrics: string;
  originKind: PastedOrigin["kind"] | "";
  originDetail: string;
  originUrl: string;
};

type Props = {
  values: PasteValues;
  errors: PastedField[];
  busy: boolean;
  onChange: (change: Partial<PasteValues>) => void;
  onSubmit: () => void;
  notice?: ReactNode;
};

const KINDS = ["officialSite", "booklet", "byEar"] as const;
const INPUT =
  "mt-1 block min-h-12 w-full rounded-xl border border-ink/30 bg-paper px-3 text-base aria-[invalid=true]:border-2 aria-[invalid=true]:border-ink";

/** The first step: the video, the pasted lyrics and where they were copied from. */
export function PasteSongDetails({ values, errors, busy, onChange, onSubmit, notice }: Props) {
  const prefix = useId();
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [errors]);

  const field = (name: PastedField) => {
    const bad = errors.includes(name);
    return {
      id: `${prefix}-${name}`,
      "aria-invalid": bad ? ("true" as const) : undefined,
      "aria-describedby": bad ? `${prefix}-${name}-error` : undefined,
    };
  };
  const error = (name: PastedField) =>
    errors.includes(name) && (
      <p id={`${prefix}-${name}-error`} className="mt-1 text-sm font-semibold">
        {es.paste.errors[name]}
      </p>
    );
  const input = (
    name: "youtubeUrl" | "title" | "artist" | "originDetail" | "originUrl",
    label: string,
  ) => (
    <div>
      <label htmlFor={`${prefix}-${name}`} className="block font-semibold">
        {label}
      </label>
      <input
        {...field(name)}
        type="text"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={values[name]}
        onChange={(event) => onChange({ [name]: event.target.value })}
        className={INPUT}
      />
      {error(name)}
    </div>
  );

  return (
    // `data-keeps-work`: this submit is part of the unsaved work, not a way out of it.
    <form
      ref={form}
      data-keeps-work
      noValidate
      autoComplete="off"
      className="mt-6"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {/* Frozen while the server checks: what was checked is what gets synced and saved. */}
      <fieldset disabled={busy} className="min-w-0 space-y-5">
        {input("youtubeUrl", es.songsAdd.fields.youtubeUrl)}
        {input("title", es.paste.fields.title)}
        {input("artist", es.paste.fields.artist)}
        <div>
          <label htmlFor={`${prefix}-lyrics`} className="block font-semibold">
            {es.paste.fields.lyrics}
          </label>
          <p id={`${prefix}-lyrics-help`} className="text-sm text-olive">
            {es.paste.lyricsHelp}
          </p>
          <textarea
            {...field("lyrics")}
            aria-describedby={`${prefix}-lyrics-help ${prefix}-lyrics-warning${
              errors.includes("lyrics") ? ` ${prefix}-lyrics-error` : ""
            }`}
            lang="en"
            rows={10}
            autoComplete="off"
            spellCheck={false}
            value={values.lyrics}
            onChange={(event) => onChange({ lyrics: event.target.value })}
            className={`${INPUT} py-2 font-reading`}
          />
          {error("lyrics")}
          <p id={`${prefix}-lyrics-warning`} className="mt-2 text-sm">
            {es.paste.refusedOrigins}
          </p>
        </div>
        <fieldset aria-describedby={field("originKind")["aria-describedby"]}>
          <legend className="font-semibold">{es.paste.originQuestion}</legend>
          {KINDS.map((kind) => (
            <label key={kind} className="flex min-h-11 items-center gap-3">
              <input
                type="radio"
                name={`${prefix}-originKind`}
                checked={values.originKind === kind}
                onChange={() => onChange({ originKind: kind })}
                className="size-5 shrink-0"
              />
              {es.paste.origins[kind]}
            </label>
          ))}
          {error("originKind")}
        </fieldset>
        {input(
          "originDetail",
          values.originKind === "byEar" ? es.paste.fields.detailOptional : es.paste.fields.detail,
        )}
        {values.originKind === "officialSite" && input("originUrl", es.paste.fields.url)}
        {notice}
        <button
          type="submit"
          className="inline-flex min-h-12 items-center rounded-full bg-lamp px-6 text-lg font-semibold text-night hover:brightness-95 disabled:opacity-60"
        >
          {es.paste.next}
        </button>
      </fieldset>
    </form>
  );
}
