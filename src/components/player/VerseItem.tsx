"use client";
import { memo, useState } from "react";
import { es } from "@/i18n/es";
import { splitPhrases } from "@/lib/sync";
import type { ReaderVerse } from "@/schemas/content";

type Props = {
  verse: ReaderVerse;
  index: number;
  current: boolean;
  mined: boolean;
  saving: boolean;
  showEn: boolean;
  showEs: boolean;
  onListen: (index: number) => void;
  onMine: (index: number) => void;
};

export const VerseItem = memo(function VerseItem({
  verse,
  index,
  current,
  mined,
  saving,
  showEn,
  showEs,
  onListen,
  onMine,
}: Props) {
  const [active, setActive] = useState<number | null>(null);
  const english = splitPhrases(
    verse.textEn,
    verse.phrasePairs.map((p) => p.en),
  );

  const choose = (phrase: number) => {
    setActive(phrase);
    if (!current) onListen(index);
  };

  return (
    <li
      data-ref={verse.ref}
      aria-current={current ? "true" : undefined}
      className="verse grid grid-cols-[2.75rem_1fr] gap-x-2 rounded-lg py-4 pr-3 sm:grid-cols-[3.5rem_1fr]"
    >
      <button
        type="button"
        aria-label={es.player.listenTo(verse.n)}
        onClick={() => onListen(index)}
        className="flex size-11 items-center justify-center justify-self-center rounded-full tabular-nums text-olive hover:bg-mist"
      >
        {verse.n}
      </button>
      <div className="min-w-0 pt-1.5 lg:grid lg:grid-cols-2 lg:gap-x-10">
        {showEn && (
          <p lang="en" className="font-reading text-[1.375rem] leading-[1.55] text-ink">
            {english
              ? english.map((phrase, i) => (
                  <span key={i}>
                    <span
                      role="button"
                      // A span flows as text; a button would break the line around each phrase.
                      // Only the current verse is in the tab order, to keep it short.
                      tabIndex={current ? 0 : -1}
                      data-active={active === i}
                      onClick={() => choose(i)}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter" && event.key !== " ") return;
                        event.preventDefault();
                        choose(i);
                      }}
                      onMouseEnter={() => setActive(i)}
                      onFocus={() => setActive(i)}
                      onMouseLeave={() => setActive(null)}
                      onBlur={() => setActive(null)}
                      className="phrase cursor-pointer"
                    >
                      {phrase.text}
                    </span>
                    {phrase.after}
                  </span>
                ))
              : verse.textEn}
          </p>
        )}
        {showEs && (
          <p lang="es" className="mt-1.5 text-[1.0625rem] leading-relaxed text-olive lg:mt-0.5">
            {verse.phrasePairs.map((pair, i) => (
              <span key={i}>
                {i > 0 && " "}
                <span data-active={active === i} className="phrase">
                  {pair.es}
                </span>
              </span>
            ))}
          </p>
        )}
        {!showEn && !showEs && <p className="pt-1 text-olive">{es.player.hiddenText}</p>}
        <div className="lg:col-span-2">
          {/* The same button in both states, so keyboard focus is not lost after adding. */}
          <button
            type="button"
            aria-label={mined ? es.player.addedVerse(verse.n) : es.player.addVerse(verse.n)}
            aria-disabled={mined || saving}
            onClick={() => onMine(index)}
            className="min-h-11 text-sm underline decoration-ink/30 underline-offset-4 hover:decoration-ink aria-disabled:cursor-default aria-disabled:font-semibold aria-disabled:text-olive aria-disabled:no-underline"
          >
            {mined ? es.player.added : es.player.add}
          </button>
        </div>
      </div>
    </li>
  );
});
