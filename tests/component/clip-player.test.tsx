// S-013 AC7: a lyric card plays its segment in a visible YouTube player.
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReviewSession } from "@/components/review/ReviewSession";
import type { ReviewCard, Stage } from "@/schemas/learning";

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
let events: { onReady: () => void; onError: (e: { data: number }) => void };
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
};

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
    await userEvent.click(screen.getByRole("button", { name: "Escuchar" }));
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
