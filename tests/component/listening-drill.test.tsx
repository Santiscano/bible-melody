// S-010: listening without grading.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ListeningDrill } from "@/components/review/ListeningDrill";
import type { DrillCard, Stage } from "@/schemas/learning";
import { chapter } from "../helpers/fixtures";
import { fakeMedia } from "../helpers/media";

const card = (n: number, stage: Stage): DrillCard => {
  const { textEn, textEs, phrasePairs, startMs, endMs } = chapter.verses[n - 1];
  return {
    id: String(n),
    stage,
    snapshot: {
      title: `Juan 1:${n}`,
      textEn,
      textEs,
      phrasePairs,
      startMs,
      endMs,
      audioUrl: chapter.audio.url,
    },
  };
};
let media: ReturnType<typeof fakeMedia>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  media = fakeMedia();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const shows = (text: string) => document.body.textContent!.includes(text);

describe("S-010 listening drill", () => {
  it("AC1 waits for a click, then plays each clip once with a pause between them", () => {
    render(<ListeningDrill cards={[card(1, 1), card(2, 1)]} />);
    expect(media.play).not.toHaveBeenCalled();
    click("Empezar");
    expect(media.play).toHaveBeenCalledTimes(1);
    expect(media.nowMs()).toBe(1000);
    media.at(3000);
    wait(1999);
    expect(shows("1 de 2")).toBe(true);
    wait(1);
    expect(shows("2 de 2")).toBe(true);
    expect(media.play).toHaveBeenCalledTimes(2);
    expect(media.nowMs()).toBe(3500);
    media.at(5500);
    wait(2000);
    expect(shows("Escuchaste todas las frases.")).toBe(true);
    wait(60_000);
    expect(media.play).toHaveBeenCalledTimes(2);
    click("Escuchar otra vez");
    expect(shows("1 de 2")).toBe(true);
    expect(media.play).toHaveBeenCalledTimes(3);
  });
  it("AC2 shows what each stage allows and no grades", () => {
    render(<ListeningDrill cards={[card(1, 1), card(2, 2), card(3, 3)]} />);
    const [a, b, c] = chapter.verses;
    expect([shows(a.textEn), shows(a.textEs)]).toEqual([true, true]);
    click("Frase siguiente");
    expect([shows(b.textEn), shows(b.textEs)]).toEqual([true, false]);
    click("Frase siguiente");
    expect([shows(c.textEn), shows(c.textEs)]).toEqual([false, false]);
    expect(screen.queryByRole("button", { name: /Bien/ })).toBeNull();
  });
  it("AC4 stops during the clip or the pause, and the keyboard works", () => {
    render(<ListeningDrill cards={[card(1, 1), card(2, 1)]} />);
    fireEvent.keyDown(window, { key: " " });
    media.at(3000);
    fireEvent.keyDown(window, { key: " " }); // stopped in the pause
    wait(5000);
    expect(shows("1 de 2")).toBe(true);
    expect(media.play).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(shows("2 de 2")).toBe(true);
    expect(media.play).toHaveBeenCalledTimes(1); // moving while stopped does not play
  });
  it("AC1 going back after the end leaves the finished state", () => {
    render(<ListeningDrill cards={[card(1, 1), card(2, 1)]} />);
    click("Frase siguiente");
    click("Frase siguiente");
    expect(shows("Escuchaste todas las frases.")).toBe(true);
    click("Frase anterior");
    expect(shows("Escuchaste todas las frases.")).toBe(false);
    expect(shows("1 de 2")).toBe(true);
  });
  it("AC4 a broken recording stops the drill and says so", () => {
    render(<ListeningDrill cards={[card(1, 1), card(2, 1)]} />);
    click("Empezar");
    fireEvent.error(media.audio());
    expect(screen.getByRole("alert").textContent).toContain("No se pudo cargar el audio");
    expect(screen.getByRole("button", { name: "Empezar" })).toBeTruthy();
  });
  it("AC5 an empty deck explains how to add sentences", () => {
    render(<ListeningDrill cards={[]} />);
    expect(shows("Tu mazo está vacío")).toBe(true);
  });
});
