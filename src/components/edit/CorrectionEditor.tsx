"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { ClipPlayer, type ClipHandle } from "@/components/player/ClipPlayer";
import { es } from "@/i18n/es";
import type {
  CorrectionResult,
  EditItem,
  EditView,
  SaveTimingInput,
  SaveTranslationInput,
} from "@/schemas/corrections";

const STEP_MS = 100;
type Clip = { key: string; startMs: number; endMs: number };
type Props = {
  view: EditView;
  backHref: string;
  saveTranslation: (input: SaveTranslationInput) => Promise<CorrectionResult>;
  /** Chapters only. */
  saveTiming?: (input: SaveTimingInput) => Promise<CorrectionResult>;
};

const button =
  "min-h-11 rounded-full border border-ink/30 px-4 font-semibold hover:bg-mist disabled:opacity-50";
const seconds = (ms: number) => `${(ms / 1000).toFixed(1).replace(".", ",")} s`;

/** Corrects the Spanish (S-016) and the times (S-015) of a chapter or song. Admin only. */
export function CorrectionEditor({ view, backHref, saveTranslation, saveTiming }: Props) {
  const [items, setItems] = useState(view.items);
  const [onlyPending, setOnlyPending] = useState(false);
  const [problem, setProblem] = useState("");
  /** The item saved last: its forms start again with the new values. */
  const [savedKey, setSavedKey] = useState("");
  const [clip, setClip] = useState<Clip | null>(null);
  const player = useRef<ClipHandle>(null);
  const reviewed = items.filter((i) => i.reviewed).length;
  const shown = onlyPending ? items.filter((i) => !i.reviewed) : items;
  const { audio } = view;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <Link href={backHref} className="underline underline-offset-4">
        {es.edit.back}
      </Link>
      <h1 className="mt-4 font-reading text-3xl font-semibold">{es.edit.title(view.title)}</h1>
      <p className="mt-2 text-olive">{es.edit.intro}</p>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <p className="font-semibold tabular-nums">{es.edit.reviewed(reviewed, items.length)}</p>
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            className="size-5"
            checked={onlyPending}
            onChange={(event) => setOnlyPending(event.target.checked)}
          />
          {es.edit.onlyPending}
        </label>
      </div>
      {problem && (
        <p role="alert" className="mt-2 font-semibold">
          {problem}
        </p>
      )}
      {audio && (
        <ClipPlayer
          ref={player}
          card={{
            id: clip?.key ?? "",
            snapshot: {
              title: view.title,
              textEn: "",
              textEs: "",
              phrasePairs: [],
              startMs: clip?.startMs ?? 0,
              endMs: clip?.endMs ?? 0,
              audioUrl: audio.url,
            },
          }}
          speed={1}
          onProblem={setProblem}
        />
      )}
      {shown.length === 0 && <p className="mt-8 text-lg">{es.edit.allReviewed}</p>}
      <ol className="mt-6 space-y-4">
        {shown.map((item) => (
          <li key={item.key} className="rounded-2xl bg-mist p-4 sm:p-6">
            <h2 className="flex justify-between gap-4 text-sm text-olive">
              <span>{(audio ? es.edit.verse : es.edit.line)(item.label)}</span>
              <span>{item.reviewed ? es.edit.isReviewed : es.edit.isPending}</span>
            </h2>
            <p role="status" className="font-semibold">
              {savedKey === item.key && es.edit.saved}
            </p>
            <TranslationForm
              // Another line of the same chorus may have changed this one.
              key={item.textEs}
              item={item}
              save={(spanish) =>
                saveTranslation({
                  id: view.id,
                  key: item.key,
                  textEn: item.textEn,
                  spanish,
                  shown: item.phrasePairs.map((p) => p.es),
                })
              }
              onSaved={(all) => {
                setItems(all);
                setSavedKey(item.key);
              }}
            />
            {audio && saveTiming && item.startMs !== undefined && item.endMs !== undefined && (
              <TimingForm
                // A neighbour's correction may move this verse's boundary.
                key={`${item.startMs}-${item.endMs}`}
                label={item.label}
                startMs={item.startMs}
                endMs={item.endMs}
                onListen={(startMs, endMs) => {
                  setProblem("");
                  setClip({ key: item.key, startMs, endMs });
                  // After the player has the new times.
                  setTimeout(() => player.current?.listen());
                }}
                save={(startMs, endMs) =>
                  saveTiming({
                    chapterId: view.id,
                    verseRef: item.key,
                    startMs,
                    endMs,
                    shown: { startMs: item.startMs!, endMs: item.endMs! },
                  })
                }
                onSaved={(all) => {
                  setItems(all);
                  setSavedKey(item.key);
                }}
              />
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Runs one save at a time and turns its answer into a message. */
function useSave(onSaved: (items: EditItem[]) => void) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const run = async (save: () => Promise<CorrectionResult>) => {
    setSaving(true);
    setMessage("");
    const result = await save().catch((): CorrectionResult => ({
      ok: false,
      code: "server_error",
    }));
    setSaving(false);
    if (result.ok) {
      onSaved(result.items);
    } else if (result.code === "broken_rules") {
      setMessage(result.problems.map((p) => es.edit.rules[p] ?? es.edit.rules.other).join(" "));
    } else {
      setMessage(es.errors[result.code]);
    }
  };
  return { saving, message, run };
}

function TranslationForm({
  item,
  save,
  onSaved,
}: {
  item: EditItem;
  save: (spanish: string[]) => Promise<CorrectionResult>;
  onSaved: (items: EditItem[]) => void;
}) {
  const [spanish, setSpanish] = useState(item.phrasePairs.map((p) => p.es));
  const { saving, message, run } = useSave(onSaved);
  const changed = item.phrasePairs.some((p, i) => p.es !== spanish[i]);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void run(() => save(spanish.map((s) => s.trim())));
      }}
    >
      <ul className="mt-3 space-y-3">
        {item.phrasePairs.map((pair, i) => (
          <li key={i}>
            <label className="block">
              <span lang="en" className="font-reading text-lg">
                {pair.en}
              </span>
              <textarea
                lang="es"
                rows={1}
                required
                maxLength={1000}
                className="mt-1 block field-sizing-content w-full rounded-lg border border-ink/30 bg-paper px-3 py-2"
                value={spanish[i]}
                onChange={(event) =>
                  setSpanish((all) => all.map((s, k) => (k === i ? event.target.value : s)))
                }
              />
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="submit" className={button} disabled={saving || (item.reviewed && !changed)}>
          {changed ? es.edit.saveText : es.edit.approve}
        </button>
        <p role="alert">{message}</p>
      </div>
    </form>
  );
}

function TimingForm(props: {
  label: string;
  startMs: number;
  endMs: number;
  onListen: (startMs: number, endMs: number) => void;
  save: (startMs: number, endMs: number) => Promise<CorrectionResult>;
  onSaved: (items: EditItem[]) => void;
}) {
  const [startMs, setStart] = useState(props.startMs);
  const [endMs, setEnd] = useState(props.endMs);
  const { saving, message, run } = useSave(props.onSaved);
  const edges = [
    { name: es.edit.start, value: startMs, set: setStart },
    { name: es.edit.end, value: endMs, set: setEnd },
  ];
  return (
    <fieldset className="mt-5 border-t border-ink/20 pt-4">
      <legend className="sr-only">{es.edit.times(props.label)}</legend>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {edges.map(({ name, value, set }) => (
          <div key={name} className="flex items-center gap-2">
            <button
              type="button"
              className={button}
              aria-label={es.edit.earlier(name)}
              onClick={() => set(Math.max(0, value - STEP_MS))}
            >
              −
            </button>
            <span className="tabular-nums">
              {name}: {seconds(value)}
            </span>
            <button
              type="button"
              className={button}
              aria-label={es.edit.later(name)}
              onClick={() => set(value + STEP_MS)}
            >
              +
            </button>
          </div>
        ))}
        <button type="button" className={button} onClick={() => props.onListen(startMs, endMs)}>
          {es.edit.listen}
        </button>
        <button
          type="button"
          className={button}
          disabled={saving || (startMs === props.startMs && endMs === props.endMs)}
          onClick={() => void run(() => props.save(startMs, endMs))}
        >
          {es.edit.saveTimes}
        </button>
      </div>
      <p role="alert" className="mt-2">
        {message}
      </p>
    </fieldset>
  );
}
