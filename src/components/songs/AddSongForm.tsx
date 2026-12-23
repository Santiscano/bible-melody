"use client";
import { useActionState, useEffect, useId, useRef } from "react";
import { es } from "@/i18n/es";
import type { AddSongFormState } from "@/schemas/songs";

type Props = {
  action: (previous: AddSongFormState, data: FormData) => Promise<AddSongFormState>;
  /** Prefilled link, for example after a song whose lyrics were not found. */
  initialYoutubeUrl?: string;
};

type FieldName = "youtubeUrl" | "lrclibId" | "title" | "artist" | "offsetMs";

/** Form order; also the order focus goes to the first problem. `input` is the name sent in the form. */
const FIELDS: { name: FieldName; input: string }[] = [
  { name: "youtubeUrl", input: "youtubeUrl" },
  { name: "lrclibId", input: "lrclib" },
  { name: "title", input: "title" },
  { name: "artist", input: "artist" },
  { name: "offsetMs", input: "offsetMs" },
];

const label = (name: FieldName) =>
  name === "lrclibId" ? es.songsAdd.fields.lrclib : es.songsAdd.fields[name];

export function AddSongForm({ action, initialYoutubeUrl = "" }: Props) {
  const [state, formAction, pending] = useActionState(action, null);
  const prefix = useId();
  const form = useRef<HTMLFormElement>(null);
  const invalid = state && state.code === "invalidInput" ? (state.fields ?? []) : [];
  const values = state?.values ?? {};

  useEffect(() => {
    const first = FIELDS.find(({ name }) => invalid.includes(name));
    const target = first && form.current?.elements.namedItem(first.input);
    if (target instanceof HTMLInputElement) target.focus();
    // Runs once per answer from the server.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form ref={form} action={formAction} noValidate className="mt-6 space-y-5">
      {FIELDS.map(({ name, input }) => {
        const bad = invalid.includes(name);
        const id = `${prefix}-${input}`;
        return (
          <div key={name}>
            <label htmlFor={id} className="block font-semibold">
              {label(name)}
            </label>
            <input
              id={id}
              name={input}
              type="text"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              defaultValue={values[input] ?? (input === "youtubeUrl" ? initialYoutubeUrl : "")}
              aria-invalid={bad ? "true" : undefined}
              aria-describedby={bad ? `${id}-error` : undefined}
              className="mt-1 block min-h-12 w-full rounded-xl border border-ink/30 bg-paper px-3 text-base aria-[invalid=true]:border-2 aria-[invalid=true]:border-ink"
            />
            {bad && (
              <p id={`${id}-error`} className="mt-1 text-sm font-semibold">
                {es.songsAdd.errors[name]}
              </p>
            )}
          </div>
        );
      })}

      {state?.code === "serverError" && (
        <p role="alert" className="font-semibold">
          {es.songsAdd.serverError}
        </p>
      )}
      {state?.code === "unauthenticated" ||
        (state?.code === "forbidden" && (
          <p role="alert" className="font-semibold">
            {es.songsAdd.unavailable}
          </p>
        ))}

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-12 items-center rounded-full bg-lamp px-6 text-lg font-semibold text-night hover:brightness-95 disabled:opacity-60"
        >
          {es.songsAdd.submit}
        </button>
        {pending && <p className="text-olive">{es.songsAdd.searching}</p>}
      </div>
    </form>
  );
}
