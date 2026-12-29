import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SongPlayer } from "@/components/songs/SongPlayer";
import type { SongView } from "@/schemas/content";
import { song } from "../helpers/fixtures";
import { BOOKLET, BY_EAR, SITE, type Origin } from "../helpers/paste";

const view: SongView = {
  id: song._id,
  videoId: song.youtubeVideoId,
  title: song.title,
  artist: song.artist,
  channelTitle: song.channelTitle,
  videoTitle: "Test Video",
  offsetMs: 0,
  lines: song.lines.map(({ idx, startMs, endMs, textEn, textEs }) => ({
    idx,
    startMs,
    endMs,
    textEn,
    textEs,
    unit: idx === 2 ? 0 : idx, // line 3 repeats line 1
  })),
  minedUnits: [1],
};

type Options = {
  videoId: string;
  playerVars: Record<string, unknown>;
  events: {
    onReady: () => void;
    onStateChange: (e: { data: number }) => void;
    onError: (e: { data: number }) => void;
  };
};
let options: Options;
const player = {
  playVideo: vi.fn(),
  pauseVideo: vi.fn(),
  seekTo: vi.fn(),
  getCurrentTime: vi.fn(() => 0),
  destroy: vi.fn(),
};
const saveOffset = vi.fn(async () => ({ ok: true as const }));
const mineLyric = vi.fn(async () => ({ ok: true as const, created: true }));

let autoReady = true;
beforeEach(() => {
  autoReady = true;
  vi.clearAllMocks();
  Object.assign(window, {
    YT: {
      PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2 },
      Player: function (_el: HTMLElement, o: Options) {
        options = o;
        if (autoReady) setTimeout(() => o.events.onReady());
        return player;
      },
    },
  });
});
afterEach(cleanup);

const open = async (offsetMs = 0) => {
  render(<SongPlayer song={{ ...view, offsetMs }} saveOffset={saveOffset} mineLyric={mineLyric} />);
  await act(() => new Promise((r) => setTimeout(r, 0)));
};

describe("S-011 song page", () => {
  it("AC2 shows every line in both languages, and the required attributions", async () => {
    await open();
    for (const line of song.lines) {
      expect(screen.getByText(line.textEn)).toBeTruthy();
      expect(screen.getByText(line.textEs)).toBeTruthy();
    }
    const video = within(screen.getByRole("region", { name: "Video y controles" })).getByRole(
      "link",
      {
        name: /Video: «Test Video» — Test Channel · YouTube/,
      },
    );
    expect(video.getAttribute("href")).toBe("https://www.youtube.com/watch?v=AAAAAAAAAAA");
    expect(screen.getByText(/Letra sincronizada: LRCLIB \(lrclib\.net\)/)).toBeTruthy();
    expect(
      screen.getByText("Traducción de estudio generada automáticamente (no oficial)."),
    ).toBeTruthy();
  });

  it("S-013 AC1 AC3 adds a line once and marks every repeat; mined lines start as added", async () => {
    await open();
    expect(screen.getByRole("button", { name: "La línea 2 está en tu mazo" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Agregar al mazo la línea 1" }));
    expect(mineLyric).toHaveBeenCalledWith({ songId: view.id, lineIdx: 0 });
    expect(screen.getByRole("button", { name: "La línea 3 está en tu mazo" })).toBeTruthy();
    expect(screen.getByText("Línea 1 agregada a tu mazo.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "La línea 3 está en tu mazo" }));
    expect(mineLyric).toHaveBeenCalledTimes(1);
  });

  it("AC2 loads the video without autoplay and with the page origin", async () => {
    await open();
    expect(options.videoId).toBe("AAAAAAAAAAA");
    expect(options.playerVars.autoplay ?? 0).toBe(0);
    expect(options.playerVars.origin).toBe(window.location.origin);
  });

  it("AC3 choosing a line moves the video to it and plays", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Escuchar línea 2" }));
    expect(player.seekTo).toHaveBeenCalledWith(3, true);
    expect(player.playVideo).toHaveBeenCalled();
  });

  it("AC4 moves the lyrics in 0.25 s steps, saves it, and seeks with it", async () => {
    await open(250);
    expect(screen.getByText("+0,25 s")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Adelantar la letra" }));
    expect(saveOffset).toHaveBeenLastCalledWith({ songId: "AAAAAAAAAAA", offsetMs: 500 });
    expect(screen.getByText("+0,50 s")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Escuchar línea 2" }));
    expect(player.seekTo).toHaveBeenLastCalledWith(2.5, true);
    await userEvent.click(screen.getByRole("button", { name: "Retrasar la letra" }));
    await userEvent.click(screen.getByRole("button", { name: "Retrasar la letra" }));
    await userEvent.click(screen.getByRole("button", { name: "Retrasar la letra" }));
    expect(screen.getByText("−0,25 s")).toBeTruthy();
  });

  it("plays and pauses from its own button and with Space", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Reproducir" }));
    expect(player.playVideo).toHaveBeenCalledTimes(1);
    act(() => options.events.onStateChange({ data: 1 }));
    fireEvent.keyDown(document.body, { key: " " });
    expect(player.pauseVideo).toHaveBeenCalledTimes(1);
  });

  it("AC6 says when YouTube cannot play the video, and keeps the lyrics", async () => {
    await open();
    act(() => options.events.onError({ data: 100 }));
    expect(screen.getByRole("alert").textContent).toMatch(/no está disponible/);
    expect(screen.getByText(song.lines[0].textEn)).toBeTruthy();
    // Text-only page: no dead player box, no controls that cannot work
    expect(document.querySelector("[data-video]")?.hasAttribute("hidden")).toBe(true);
    expect(screen.getByRole("button", { name: "Reproducir" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Escuchar línea 1" }).hasAttribute("disabled")).toBe(
      true,
    );
  });

  it("ignores the keyboard until the player is ready", async () => {
    autoReady = false;
    await open();
    fireEvent.keyDown(document.body, { key: " " });
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    expect(player.playVideo).not.toHaveBeenCalled();
    expect(player.seekTo).not.toHaveBeenCalled();
  });

  it.each([
    ["Adelantar la letra", 9_750, 10_250, "+10,25 s"],
    ["Retrasar la letra", -9_750, -10_250, "−10,25 s"],
  ])("S-047 AC1 %s goes past 10 s and announces the value", async (name, from, to, text) => {
    await open(from);
    const button = screen.getByRole("button", { name });
    await userEvent.click(button);
    await userEvent.click(button);
    expect(screen.getByText(text).getAttribute("aria-live")).toBe("polite");
    expect(button.hasAttribute("disabled")).toBe(false);
    expect(saveOffset).toHaveBeenLastCalledWith({ songId: "AAAAAAAAAAA", offsetMs: to });
  });

  it("S-047 AC2 moves 5 s at once, and a line is found 20 s later in the video", async () => {
    await open();
    const later = screen.getByRole("button", { name: "Retrasar 5 segundos la letra" });
    for (let i = 0; i < 4; i++) await userEvent.click(later);
    expect(screen.getByText("−20,00 s")).toBeTruthy();
    expect(saveOffset).toHaveBeenLastCalledWith({ songId: "AAAAAAAAAAA", offsetMs: -20_000 });
    await userEvent.click(screen.getByRole("button", { name: "Escuchar línea 2" }));
    expect(player.seekTo).toHaveBeenLastCalledWith(23, true);
    await userEvent.click(screen.getByRole("button", { name: "Adelantar 5 segundos la letra" }));
    expect(screen.getByText("−15,00 s")).toBeTruthy();
  });

  it("stops the player when leaving the page", async () => {
    await open();
    cleanup();
    expect(player.destroy).toHaveBeenCalled();
  });
});

describe("S-046 AC1 the credit of a pasted song (licensing P5)", () => {
  const openPasted = async (credit: Origin) => {
    const pasted: SongView = { ...view, credit };
    render(<SongPlayer song={pasted} saveOffset={saveOffset} mineLyric={mineLyric} />);
    await act(() => new Promise((r) => setTimeout(r, 0)));
  };
  const paragraph = (text: string) =>
    screen.getByText((_, el) => el?.tagName === "P" && el.textContent === text);
  const copied = (detail: string) =>
    `Letra copiada de: ${detail}. Sincronizada a mano en esta app, no por YouTube. Letra © sus autores y editores; uso personal de estudio.`;

  it.each([
    ["an official site", SITE, "https://band.example.test/songs/harbor"],
    ["a booklet", BOOKLET, null],
  ])("AC1 names %s and does not credit LRCLIB", async (_n, credit, url) => {
    await openPasted(credit);
    const line = paragraph(copied(credit.detail!));
    const link = within(line).queryByRole("link");
    if (url) {
      expect(link?.textContent).toBe(credit.detail);
      expect(link?.getAttribute("href")).toBe(url);
    } else expect(link).toBeNull();
    expect(document.body.textContent).not.toMatch(/LRCLIB/i);
    expect(
      screen.getByText("Traducción de estudio generada automáticamente (no oficial)."),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: /Video: «Test Video» — Test Channel/ })).toBeTruthy();
  });
  it("AC1 says it was transcribed by ear, without showing the detail", async () => {
    await openPasted({ kind: "byEar", detail: "From an invented live take" });
    expect(
      paragraph(
        "Letra transcrita de oído. Sincronizada a mano en esta app, no por YouTube. Letra © sus autores y editores; uso personal de estudio.",
      ),
    ).toBeTruthy();
    expect(document.body.textContent).not.toContain("From an invented live take");
    expect(document.body.textContent).not.toMatch(/LRCLIB/i);
  });
  it("AC1 by ear without a detail shows the same credit", async () => {
    await openPasted(BY_EAR);
    expect(screen.getByText(/^Letra transcrita de oído\./)).toBeTruthy();
  });
});
