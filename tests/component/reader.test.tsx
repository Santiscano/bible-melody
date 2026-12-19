import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Reader } from "@/components/player/Reader";
import type { ChapterView } from "@/schemas/content";
import { chapter as doc, version } from "../helpers/fixtures";
import { fakeMedia } from "../helpers/media";

const view: ChapterView = {
  id: doc._id,
  title: doc.title,
  versionName: version.name,
  audio: doc.audio,
  attributions: [version.attribution, doc.audio.attribution],
  verses: doc.verses,
  minedRefs: ["JHN.1.3"],
};
const mine = vi.fn();
let media: ReturnType<typeof fakeMedia>;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const current = () =>
  document.querySelector('[aria-current="true"]')?.getAttribute("data-ref") ?? null;

beforeEach(() => {
  media = fakeMedia();
  Element.prototype.scrollIntoView = vi.fn();
  mine.mockReset().mockResolvedValue({ ok: true, created: true });
  render(<Reader chapter={view} mineVerse={mine} />);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("S-005 reader playback", () => {
  it("AC1 marks the verse being narrated", () => {
    expect(current()).toBeNull();
    media.at(1200);
    expect(current()).toBe("JHN.1.1");
    media.at(3600);
    expect(current()).toBe("JHN.1.2");
  });
  it("AC2 moves with next, previous and by choosing a verse", async () => {
    media.at(1200);
    await userEvent.click(button("Versículo siguiente"));
    expect(media.nowMs()).toBe(3350);
    media.at(3600);
    await userEvent.click(button("Versículo anterior"));
    expect(media.nowMs()).toBe(850);
    await userEvent.click(button("Escuchar versículo 3"));
    expect(media.nowMs()).toBe(5850);
    expect(media.play).toHaveBeenCalled();
  });
  it("AC3 replays the verse while repeat is on", async () => {
    media.at(3600);
    await userEvent.click(button("Repetir versículo"));
    expect(button("Repetir versículo").getAttribute("aria-pressed")).toBe("true");
    media.at(5760);
    expect(media.nowMs()).toBe(3350);
    await userEvent.click(button("Repetir versículo"));
    media.at(5760);
    expect(media.nowMs()).toBe(5760);
  });
  it("AC3 moves the repetition to the verse chosen afterwards", async () => {
    media.at(3600);
    await userEvent.click(button("Repetir versículo"));
    await userEvent.click(button("Versículo siguiente"));
    media.at(8260);
    expect(media.nowMs()).toBe(5850);
  });
  it("AC4 starts at 0.75 and changes speed", async () => {
    expect(media.audio().playbackRate).toBe(0.75);
    await userEvent.click(screen.getByRole("radio", { name: "0,9×" }));
    expect(media.audio().playbackRate).toBe(0.9);
  });
  it("AC5 shows text, audio and AI translation attributions", () => {
    for (const text of [version.attribution, doc.audio.attribution, /generada con IA/]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
  });
  it("supports the keyboard", async () => {
    media.at(1200);
    await userEvent.keyboard("{ArrowRight}");
    expect(media.nowMs()).toBe(3350);
    await userEvent.keyboard(" ");
    expect(media.pause).toHaveBeenCalled();
  });
});

describe("S-005 details", () => {
  it("has a shortcut for every control", async () => {
    await userEvent.keyboard("s");
    expect(screen.queryByText("salió temprano.")).toBeNull();
    await userEvent.keyboard("e");
    expect(screen.queryByText("left early.")).toBeNull();
    media.at(3600);
    await userEvent.keyboard("r");
    expect(button("Repetir versículo").getAttribute("aria-pressed")).toBe("true");
    await userEvent.keyboard("a");
    expect(mine).toHaveBeenCalledWith({ chapterId: "TEST:JHN.1", verseRef: "JHN.1.2" });
  });
  it("leaves Space to a control reached with the keyboard, but not to one that was clicked", async () => {
    await userEvent.click(button("Repetir versículo"));
    media.play.mockClear();
    await userEvent.keyboard(" ");
    expect(media.play).toHaveBeenCalledTimes(1);
    const repeat = button("Repetir versículo");
    expect(repeat.getAttribute("aria-pressed")).toBe("true");
    for (let i = 0; i < 40 && document.activeElement !== repeat; i++) await userEvent.tab();
    expect(document.activeElement).toBe(repeat);
    await userEvent.keyboard(" ");
    expect(repeat.getAttribute("aria-pressed")).toBe("false");
  });
  it("keeps keyboard focus when a letter shortcut is used", async () => {
    const next = button("Versículo siguiente");
    for (let i = 0; i < 40 && document.activeElement !== next; i++) await userEvent.tab();
    await userEvent.keyboard("s");
    expect(document.activeElement).toBe(next);
  });
  it("says so when the verse is already in the deck", async () => {
    media.at(3600);
    await userEvent.keyboard("a");
    expect(
      await screen.findByRole("button", { name: "El versículo 2 está en tu mazo" }),
    ).toBeTruthy();
    await userEvent.keyboard("a");
    expect(mine).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status").textContent).toBe("El versículo 2 está en tu mazo");
  });
  it("stops when leaving the page", () => {
    media.pause.mockClear();
    cleanup();
    expect(media.pause).toHaveBeenCalled();
  });
  it("explains an audio file that cannot be played", async () => {
    media.play.mockRejectedValue(new DOMException("no source", "NotSupportedError"));
    await userEvent.click(button("Reproducir"));
    expect(await screen.findByText(/No se pudo cargar el audio/)).toBeTruthy();
  });
  it("repeats the last verse when the recording ends", async () => {
    media.at(6500);
    await userEvent.click(button("Repetir versículo"));
    act(() => void media.audio().dispatchEvent(new Event("ended")));
    expect(media.nowMs()).toBe(5850);
  });
});

describe("S-006 toggles", () => {
  it("AC1 hides and restores Spanish", async () => {
    expect(screen.queryByText("salió temprano.")).toBeTruthy();
    await userEvent.click(button("Español"));
    expect(screen.queryByText("salió temprano.")).toBeNull();
    await userEvent.click(button("Español"));
    expect(screen.queryByText("salió temprano.")).toBeTruthy();
  });
  it("AC2 hides English without stopping the audio", async () => {
    await userEvent.click(button("Reproducir"));
    media.pause.mockClear();
    await userEvent.click(button("Inglés"));
    expect(screen.queryByText("left early.")).toBeNull();
    expect(media.pause).not.toHaveBeenCalled();
  });
  it("AC3 highlights the matching Spanish phrase", async () => {
    await userEvent.click(button("left early."));
    expect(screen.getByText("salió temprano.").getAttribute("data-active")).toBe("true");
    expect(screen.getByText("El barco pequeño").getAttribute("data-active")).toBe("false");
  });
});

describe("S-007 mining", () => {
  const verse = (n: number) =>
    within(document.querySelector(`[data-ref="JHN.1.${n}"]`) as HTMLElement);
  it("AC1 adds the verse and shows it as added", async () => {
    await userEvent.click(button("Agregar al mazo el versículo 2"));
    expect(mine).toHaveBeenCalledWith({ chapterId: "TEST:JHN.1", verseRef: "JHN.1.2" });
    expect(await verse(2).findByText("En tu mazo")).toBeTruthy();
  });
  it("AC2 shows verses that were already in the deck", () => {
    expect(verse(3).getByText("En tu mazo")).toBeTruthy();
    expect(verse(3).queryByRole("button", { name: /Agregar/ })).toBeNull();
  });
  it("AC1 saves two verses added one right after the other", async () => {
    const finish: (() => void)[] = [];
    mine.mockImplementation(
      () => new Promise((r) => finish.push(() => r({ ok: true, created: true }))),
    );
    await userEvent.click(button("Agregar al mazo el versículo 1"));
    await userEvent.click(button("Agregar al mazo el versículo 2"));
    expect(mine).toHaveBeenCalledTimes(2);
    act(() => finish.forEach((f) => f()));
    expect(await verse(1).findByText("En tu mazo")).toBeTruthy();
    expect(await verse(2).findByText("En tu mazo")).toBeTruthy();
  });
  it.each([
    [
      "a rejected result",
      () => mine.mockResolvedValue({ ok: false, code: "verse_not_found" }),
      /ya no existe/,
    ],
    ["a network failure", () => mine.mockRejectedValue(new Error("offline")), /Revisa la conexión/],
  ])("AC3 explains %s and keeps the button", async (_name, arrange, message) => {
    arrange();
    await userEvent.click(button("Agregar al mazo el versículo 1"));
    expect(await screen.findByText(message)).toBeTruthy();
    expect(button("Agregar al mazo el versículo 1")).toBeTruthy();
  });
});

describe("S-019 AC3 omitted verses", () => {
  it("explains a verse number that this version leaves out, and only then", () => {
    expect(screen.queryByText(/no incluye/)).toBeNull();
    cleanup();
    const verses = [view.verses[0], view.verses[2]];
    render(<Reader chapter={{ ...view, verses }} mineVerse={mine} />);
    expect(screen.getByText("Esta versión de la Biblia no incluye el versículo 2.")).toBeTruthy();
  });
});

describe("S-024 AC5 audio that the provider cannot serve", () => {
  it("AC5 shows the audio error when the audio element fails, and the page keeps working", async () => {
    act(() => void media.audio().dispatchEvent(new Event("error")));
    expect(await screen.findByText(/No se pudo cargar el audio/)).toBeTruthy();
    expect(screen.getByText("left early.")).toBeTruthy();
    expect(screen.getByText("by the water.")).toBeTruthy();
    await userEvent.click(button("Agregar al mazo el versículo 2"));
    expect(mine).toHaveBeenCalledWith({ chapterId: "TEST:JHN.1", verseRef: "JHN.1.2" });
  });
});

describe("chapter seek bar", () => {
  const bar = () => screen.getByRole("slider", { name: "Posición en el capítulo" });
  const drag = (ms: number) => act(() => void fireEvent.change(bar(), { target: { value: ms } }));

  it("moves the audio to the chosen point and marks the verse narrated there", () => {
    drag(3600);
    expect(media.nowMs()).toBe(3600);
    expect(current()).toBe("JHN.1.2");
    drag(1200);
    expect(media.nowMs()).toBe(1200);
    expect(current()).toBe("JHN.1.1");
  });
  it("keeps English and Spanish of the chosen verse together", () => {
    drag(6500);
    drag(1200);
    const verse = document.querySelector('[aria-current="true"]') as HTMLElement;
    expect(within(verse).getByText("left early.")).toBeTruthy();
    expect(within(verse).getByText("salió temprano.")).toBeTruthy();
  });
  it("follows playback and tells the time", () => {
    expect(bar().getAttribute("max")).toBe("9000");
    media.at(3600);
    expect((bar() as HTMLInputElement).value).toBe("3600");
    expect(bar().getAttribute("aria-valuetext")).toBe("0:03 de 0:09");
  });
  it("is not held back by a verse chosen just before", async () => {
    await userEvent.click(button("Escuchar versículo 3"));
    drag(1200);
    expect(current()).toBe("JHN.1.1");
    media.at(3600);
    expect(current()).toBe("JHN.1.2");
  });
  it("moves the repetition to the verse chosen on the bar", async () => {
    media.at(1200);
    await userEvent.click(button("Repetir versículo"));
    drag(6500);
    media.at(8260);
    expect(media.nowMs()).toBe(5850);
  });
  it("does not start playback while paused", () => {
    media.play.mockClear();
    drag(3600);
    expect(media.play).not.toHaveBeenCalled();
  });
});

describe("chapter seek bar keyboard", () => {
  it("moves five seconds with the arrows when reached with the keyboard", async () => {
    const bar = screen.getByRole("slider", { name: "Posición en el capítulo" });
    for (let i = 0; i < 40 && document.activeElement !== bar; i++) await userEvent.tab();
    expect(document.activeElement).toBe(bar);
    await userEvent.keyboard("{ArrowRight}");
    expect(media.nowMs()).toBe(5000);
    expect(current()).toBe("JHN.1.2");
    await userEvent.keyboard("{ArrowLeft}");
    expect(media.nowMs()).toBe(0);
  });
});
