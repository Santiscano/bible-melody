import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewSession } from "@/components/review/ReviewSession";
import type { ReviewCard, Stage } from "@/schemas/learning";
import { chapter } from "../helpers/fixtures";
import { fakeMedia } from "../helpers/media";

const card = (n: number, stage: Stage, reps = 0): ReviewCard => {
  const { textEn, textEs, phrasePairs, startMs, endMs } = chapter.verses[n - 1];
  return {
    id: String(n).repeat(24),
    verseRef: `JHN.1.${n}`,
    reps,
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
    preview: { 1: 1, 2: 10, 3: 1440, 4: 8 * 1440 },
  };
};
const grade = vi.fn();
let clock = 0;
/** The learner takes a moment before answering. */
const settle = () => (clock += 1000);
let media: ReturnType<typeof fakeMedia>;
const start = (cards: ReviewCard[], hasCards = true) =>
  render(
    <ReviewSession cards={cards} hasCards={hasCards} nextReviewMinutes={null} gradeCard={grade} />,
  );
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const sees = (n: number) => ({
  en: document.body.textContent?.includes(chapter.verses[n - 1].textEn),
  es: document.body.textContent?.includes(chapter.verses[n - 1].textEs),
});

beforeEach(() => {
  const real = performance.now.bind(performance);
  clock = 0;
  vi.spyOn(performance, "now").mockImplementation(() => real() + clock);
  media = fakeMedia();
  grade.mockReset().mockResolvedValue({ ok: true, repeat: null, nextReviewMinutes: 1440 });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("S-009 review session", () => {
  it("AC1 stage 1 plays the clip and shows both languages", () => {
    start([card(1, 1)]);
    expect(media.play).toHaveBeenCalled();
    expect(media.nowMs()).toBe(1000);
    expect(sees(1)).toEqual({ en: true, es: true });
    expect(button(/Bien/)).toBeTruthy();
  });
  it("S-025 AC1 AC2 does not preload the chapter, and cards of one chapter share the element", async () => {
    start([card(1, 1), card(2, 1)]);
    const audio = media.audio();
    expect(audio.preload).toBe("metadata");
    settle();
    await userEvent.click(button(/Bien/));
    await waitFor(() => expect(sees(2).en).toBe(true));
    expect(media.audio()).toBe(audio);
    expect(media.nowMs()).toBe(3500);
  });
  it("stops the clip at its end", () => {
    start([card(1, 1)]);
    media.at(3001);
    expect(media.pause).toHaveBeenCalled();
  });
  it("AC2 stage 2 hides Spanish until checking, without counting a hint", async () => {
    start([card(1, 2)]);
    expect(sees(1)).toEqual({ en: true, es: false });
    expect(screen.queryByRole("button", { name: /Bien/ })).toBeNull();
    await userEvent.click(button("Ya la entendí, comprobar"));
    expect(sees(1).es).toBe(true);
    settle();
    await userEvent.click(button(/Bien/));
    expect(grade).toHaveBeenCalledWith(
      expect.objectContaining({ rating: 3, hintUsed: false, expectedReps: 0 }),
    );
  });
  it("AC2 the translation before checking counts as a hint and limits the grade", async () => {
    start([card(1, 2)]);
    await userEvent.click(button("Ver traducción"));
    expect((button(/Bien/) as HTMLButtonElement).disabled).toBe(true);
    settle();
    await userEvent.click(button(/Difícil/));
    expect(grade).toHaveBeenCalledWith(expect.objectContaining({ rating: 2, hintUsed: true }));
  });
  it("AC3 stage 3 shows no text until asked", async () => {
    start([card(1, 3)]);
    expect(sees(1)).toEqual({ en: false, es: false });
    await userEvent.click(button("Mostrar texto"));
    expect(sees(1)).toEqual({ en: true, es: true });
  });
  it("AC4 AC5 advances after grading and finishes", async () => {
    start([card(1, 1), card(2, 1)]);
    settle();
    await userEvent.click(button(/Bien/));
    await waitFor(() => expect(sees(2).en).toBe(true));
    expect(sees(1).en).toBe(false);
    settle();
    await userEvent.click(button(/Bien/));
    expect(await screen.findByText("¡Terminaste por hoy!")).toBeTruthy();
    expect(screen.getByText("Próximo repaso: en 1 día.")).toBeTruthy();
  });
  it("AC4 brings back a card that is due again soon", async () => {
    grade.mockResolvedValueOnce({ ok: true, repeat: card(1, 1, 1) });
    start([card(1, 1)]);
    settle();
    await userEvent.click(button(/Otra vez/));
    await waitFor(() => expect(button(/Bien/)).toBeTruthy());
    settle();
    await userEvent.click(button(/Bien/));
    expect(grade).toHaveBeenLastCalledWith(expect.objectContaining({ expectedReps: 1 }));
  });
  it("AC6 sends one grade for a double click", async () => {
    let finish: (value: unknown) => void = () => {};
    grade.mockReturnValue(new Promise((r) => (finish = r)));
    start([card(1, 1), card(2, 1)]);
    settle();
    await userEvent.dblClick(button(/Bien/));
    expect(grade).toHaveBeenCalledTimes(1);
    finish({ ok: true, repeat: null });
    await waitFor(() => expect(sees(2).en).toBe(true));
  });
  it("keeps the card and explains when saving fails", async () => {
    grade.mockRejectedValueOnce(new Error("offline"));
    start([card(1, 1)]);
    settle();
    await userEvent.click(button(/Bien/));
    expect(await screen.findByText(/Revisa la conexión/)).toBeTruthy();
    expect(sees(1).en).toBe(true);
  });
  it("skips a card already graded elsewhere", async () => {
    grade.mockResolvedValueOnce({ ok: false, code: "stale_card" });
    start([card(1, 1), card(2, 1)]);
    settle();
    await userEvent.click(button(/Bien/));
    await waitFor(() => expect(sees(2).en).toBe(true));
    expect(screen.getByText(/ya estaba calificada/)).toBeTruthy();
  });
  it("grades with the keyboard only after revealing", async () => {
    start([card(1, 3)]);
    await userEvent.keyboard("3");
    expect(grade).not.toHaveBeenCalled();
    await userEvent.click(button("Mostrar texto"));
    settle();
    await userEvent.keyboard("3");
    expect(grade).toHaveBeenCalledTimes(1);
  });
  it("invites to read when the deck is empty", () => {
    start([], false);
    expect(screen.getByText("Tu mazo está vacío")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ir a la Biblia" })).toBeTruthy();
  });

  it("AC6 a second click does not grade the card that has just appeared", async () => {
    start([card(1, 1), card(2, 1)]);
    settle();
    await userEvent.click(button(/Bien/));
    await waitFor(() => expect(sees(2).en).toBe(true));
    await userEvent.click(button(/Bien/));
    expect(grade).toHaveBeenCalledTimes(1);
    settle();
    await userEvent.click(button(/Bien/));
    expect(grade).toHaveBeenCalledTimes(2);
  });
  it("AC6 a second click on reveal does not grade", async () => {
    start([card(1, 3)]);
    settle();
    await userEvent.click(button("Mostrar texto"));
    await userEvent.click(button(/Difícil/));
    expect(grade).not.toHaveBeenCalled();
  });
  it("AC6 a held key grades once", async () => {
    start([card(1, 1), card(2, 1)]);
    settle();
    fireEvent.keyDown(window, { key: "3" });
    await waitFor(() => expect(sees(2).en).toBe(true));
    settle();
    fireEvent.keyDown(window, { key: "3", repeat: true });
    expect(grade).toHaveBeenCalledTimes(1);
  });
  it("limits the keyboard grade after a hint", async () => {
    start([card(1, 2)]);
    await userEvent.click(button("Ver traducción"));
    settle();
    await userEvent.keyboard("4");
    expect(grade).not.toHaveBeenCalled();
  });
  it("can be done with the keyboard: Space listens, Enter reveals, focus stays on the card", async () => {
    start([card(1, 3)]);
    media.play.mockClear();
    expect(document.activeElement?.tagName).toBe("ARTICLE");
    await userEvent.keyboard(" ");
    expect(media.play).toHaveBeenCalledTimes(1);
    await userEvent.keyboard("{Enter}");
    expect(sees(1).en).toBe(true);
    expect(document.activeElement?.tagName).toBe("ARTICLE");
  });
  it("plays slowly by default and stops when leaving", async () => {
    const { unmount } = start([card(1, 1)]);
    expect(media.audio().playbackRate).toBe(0.75);
    await userEvent.click(screen.getByRole("radio", { name: "1×" }));
    expect(media.audio().playbackRate).toBe(1);
    media.pause.mockClear();
    unmount();
    expect(media.pause).toHaveBeenCalled();
  });
  it("explains an audio file that cannot be played", async () => {
    media.play.mockRejectedValue(new DOMException("no source", "NotSupportedError"));
    start([card(1, 1)]);
    expect(await screen.findByText(/No se pudo cargar el audio/)).toBeTruthy();
  });

  it("AC6 an ignored click does not leave the keyboard on a grade button", async () => {
    start([card(1, 1)]);
    await userEvent.click(button(/Bien/));
    expect(grade).not.toHaveBeenCalled();
    expect(document.activeElement?.tagName).toBe("ARTICLE");
  });
  it("AC6 holding Space never presses a clicked button", async () => {
    start([card(1, 1)]);
    button(/Bien/).focus();
    fireEvent.pointerDown(button(/Bien/));
    expect(fireEvent.keyDown(button(/Bien/), { key: " ", repeat: true })).toBe(false);
    fireEvent.keyDown(button(/Bien/), { key: " " });
    expect(document.activeElement?.tagName).toBe("ARTICLE");
  });
  it("moves focus to the closing message after the last card", async () => {
    start([card(1, 1)]);
    settle();
    await userEvent.click(button(/Bien/));
    const done = await screen.findByRole("heading", { name: "¡Terminaste por hoy!" });
    expect(document.activeElement).toBe(done);
  });
});
