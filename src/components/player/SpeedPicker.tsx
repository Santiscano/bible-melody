"use client";
import { useId } from "react";
import { es } from "@/i18n/es";

export const SPEEDS = [0.75, 0.9, 1] as const;
export type Speed = (typeof SPEEDS)[number];
/** Slow by default: the recording is above the learner's level (docs/research/level-check.md). */
export const DEFAULT_SPEED: Speed = 0.75;

export function SpeedPicker({ value, onChange }: { value: Speed; onChange: (s: Speed) => void }) {
  const name = useId();
  return (
    <fieldset className="flex items-center rounded-full bg-mist p-1">
      <legend className="sr-only">{es.player.speed}</legend>
      {SPEEDS.map((speed) => (
        <label
          key={speed}
          className="flex min-h-11 min-w-12 cursor-pointer items-center justify-center rounded-full px-2 text-sm tabular-nums has-checked:bg-ink has-checked:text-paper has-focus-visible:outline-2"
        >
          <input
            type="radio"
            name={name}
            className="sr-only"
            checked={value === speed}
            onChange={() => onChange(speed)}
          />
          {`${String(speed).replace(".", ",")}×`}
        </label>
      ))}
    </fieldset>
  );
}
