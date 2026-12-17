import { act } from "@testing-library/react";
import { vi } from "vitest";

/** Minimal controllable replacement for the media features jsdom does not implement. */
export function fakeMedia() {
  const proto = window.HTMLMediaElement.prototype;
  let paused = true;
  vi.spyOn(proto, "paused", "get").mockImplementation(() => paused);
  const play = vi.spyOn(proto, "play").mockImplementation(async function (this: HTMLMediaElement) {
    paused = false;
    this.dispatchEvent(new Event("play"));
  });
  const pause = vi.spyOn(proto, "pause").mockImplementation(function (this: HTMLMediaElement) {
    if (paused) return;
    paused = true;
    this.dispatchEvent(new Event("pause"));
  });
  const audio = () => document.querySelector("audio") as HTMLAudioElement;
  const at = (ms: number) =>
    act(() => {
      audio().currentTime = ms / 1000;
      audio().dispatchEvent(new Event("timeupdate"));
    });
  return { play, pause, audio, at, nowMs: () => Math.round(audio().currentTime * 1000) };
}
