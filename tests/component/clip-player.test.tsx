// S-013 AC7: a lyric card plays its segment in a visible YouTube player.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ListeningDrill } from "@/components/review/ListeningDrill";
import { ReviewSession } from "@/components/review/ReviewSession";
import type { ReviewCard, Stage } from "@/schemas/learning";
import { fakeMedia } from "../helpers/media";

const card = (stage: Stage): ReviewCard => ({
  id: "a".repeat(24),
  verseRef: "AAAAAAAAAAA.0",
  reps: 0,
  stage,
  offsetMs: 500,
  snapshot: {
    title: "Test Song · Test Artist",
    textEn: "Light is on the hill",
    textEs: "La luz está en la colina",
    phrasePairs: [],
    startMs: 5000,
    endMs: 8000,
    video: { videoId: "AAAAAAAAAAA", title: "Test Video", channelTitle: "Test Channel" },
  },
  preview: { 1: 1, 2: 10, 3: 1440, 4: 11520 },
});
const player = {
  playVideo: vi.fn(),
  pauseVideo: vi.fn(),
  seekTo: vi.fn(),
  getCurrentTime: vi.fn(() => 0),
  setPlaybackRate: vi.fn(),
  destroy: vi.fn(),
};
let events: {
  onReady: () => void;
  onError: (e: { data: number }) => void;
  onStateChange: (e: { data: number }) => void;
};
const listen = () => fireEvent.click(screen.getByRole("button", { name: "Escuchar" }));
/** What YouTube answers as its position, seen by at least one frame. */
const at = async (seconds: number) => {
  player.getCurrentTime.mockReturnValue(seconds);
  await frames();
};
const frames = () => act(() => new Promise((r) => setTimeout(r, 50)));

beforeEach(() => {
  vi.clearAllMocks();
  player.getCurrentTime.mockReturnValue(0);
  Object.assign(window, {
    YT: {
      PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2 },
      Player: function (_el: HTMLElement, options: { events: typeof events }) {
        events = options.events;
        return player;
      },
    },
  });
});
afterEach(cleanup);
const start = async (stage: Stage) => {
  render(
    <ReviewSession cards={[card(stage)]} hasCards nextReviewMinutes={null} gradeCard={vi.fn()} />,
  );
  await frames();
  act(() => events.onReady());
  listen();
};

describe("S-013 AC7 the segment and nothing else", () => {
  it("does not start on its own when the session opens on a lyric card", async () => {
    render(
      <ReviewSession cards={[card(1)]} hasCards nextReviewMinutes={null} gradeCard={vi.fn()} />,
    );
    await frames();
    act(() => events.onReady());
    expect(player.playVideo).not.toHaveBeenCalled();
  });
  it("plays again although YouTube still answers the old position", async () => {
    await start(1);
    await at(5);
    await at(7.5);
    expect(player.pauseVideo).toHaveBeenCalledTimes(1);
    listen();
    await frames();
    expect(player.pauseVideo).toHaveBeenCalledTimes(1);
    await at(5);
    await at(7.6);
    expect(player.pauseVideo).toHaveBeenCalledTimes(2);
  });
  it("does not start in a hidden tab", async () => {
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await start(1);
    hidden.mockRestore();
    expect(player.playVideo).not.toHaveBeenCalled();
  });
});

describe("S-010 AC4 lyric cards in the drill", () => {
  const { snapshot, offsetMs } = card(1);
  const lyric = (id: string) => ({ id, stage: 1 as Stage, snapshot, offsetMs });
  const verse = {
    id: "v",
    stage: 1 as Stage,
    snapshot: { ...snapshot, video: undefined, audioUrl: "https://example.test/a.mp3" },
  };
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const stopped = () => screen.queryByRole("button", { name: "Empezar" }) !== null;
  const drill = async () => {
    render(<ListeningDrill cards={[lyric("x"), lyric("y")]} />);
    await frames();
    act(() => events.onReady());
    press("Empezar");
    await at(5);
  };
  it("stops before a video when the tab is hidden, but a verse goes on", async () => {
    fakeMedia();
    render(<ListeningDrill cards={[verse, lyric("x")]} />);
    press("Empezar");
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(stopped()).toBe(false);
    press("Frase siguiente");
    await frames();
    act(() => events.onReady());
    hidden.mockRestore();
    expect(player.playVideo).not.toHaveBeenCalled();
    expect(stopped()).toBe(true);
    vi.restoreAllMocks();
  });
  it("plays the first sentence again with Frase anterior during the pause", async () => {
    await drill();
    await at(7.5);
    press("Frase anterior");
    expect(player.playVideo).toHaveBeenCalledTimes(2);
  });
  it("goes on when the video ends before the segment does", async () => {
    await drill();
    act(() => events.onStateChange({ data: 0 }));
    await act(() => new Promise((r) => setTimeout(r, 2100)));
    expect(document.body.textContent).toContain("2 de 2");
  });
  it("stops when the player leaves the view", async () => {
    let seen: (entries: { isIntersecting: boolean }[]) => void = () => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: typeof seen) {
          seen = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    await drill();
    act(() => seen([{ isIntersecting: false }]));
    expect(player.pauseVideo).toHaveBeenCalled();
    expect(stopped()).toBe(true);
    vi.unstubAllGlobals();
  });
});

describe("S-013 AC7 lyric card in the review session", () => {
  it("plays the segment once ready, with the song's offset, and stops at its end", async () => {
    await start(1);
    expect(player.seekTo).toHaveBeenCalledWith(4.5, true);
    expect(player.playVideo).toHaveBeenCalledTimes(1);
    player.getCurrentTime.mockReturnValue(7.4);
    await frames();
    expect(player.pauseVideo).not.toHaveBeenCalled();
    player.getCurrentTime.mockReturnValue(7.5);
    await frames();
    expect(player.pauseVideo).toHaveBeenCalledTimes(1);
    listen();
    expect(player.playVideo).toHaveBeenCalledTimes(2);
  });
  it("stage 3 hides our text and keeps the player and its credits on screen", async () => {
    await start(3);
    expect(document.body.textContent).not.toContain("Light is on the hill");
    const host = document.querySelector<HTMLElement>("[data-video]")!;
    expect(host.hidden).toBe(false);
    expect(host.className).toContain("min-h-[200px]");
    expect(screen.getByRole("link", { name: /Video: «Test Video» — Test Channel/ })).toBeTruthy();
    expect(screen.getByText(/Letra sincronizada: LRCLIB/)).toBeTruthy();
    expect(screen.queryByText(/Traducción de estudio/)).toBeNull();
  });
  it("tells the learner when the video is not available", async () => {
    await start(1);
    act(() => events.onError({ data: 100 }));
    expect(screen.getByRole("alert").textContent).toContain("no está disponible en YouTube");
  });
  it("pauses when the tab is hidden", async () => {
    await start(1);
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(player.pauseVideo).toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
