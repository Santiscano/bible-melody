// S-017: progress page and the hook that measures listening.
import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProgressSummary } from "@/components/progress/ProgressSummary";
import { useListeningTime } from "@/lib/use-listening-time";

afterEach(cleanup);

describe("S-017 progress page", () => {
  it("AC1 AC2 AC3 shows every number as text", () => {
    render(
      <ProgressSummary
        progress={{
          stages: { 1: 4, 2: 2, 3: 1 },
          mastered: 3,
          cards: 10,
          streakDays: 1,
          minutesTotal: 75,
          days: [
            { day: "2026-01-09", minutes: 5 },
            { day: "2026-01-10", minutes: 12 },
          ],
        }}
      />,
    );
    expect(screen.getByText("1 día")).toBeTruthy();
    expect(screen.getByText("75 min")).toBeTruthy();
    const stages = screen.getAllByRole("listitem").slice(0, 4);
    expect(stages.map((li) => li.textContent)).toEqual([
      "Etapa 1: audio, inglés y español4",
      "Etapa 2: audio e inglés2",
      "Etapa 3: solo audio1",
      "Dominadas de oído3",
    ]);
    expect(screen.getByText("9 de enero: 5 min")).toBeTruthy();
  });
});

describe("S-017 AC3 useListeningTime", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const log = vi.fn(async (ms: number) => ms);
  const start = (playing: boolean) => {
    log.mockClear();
    return renderHook(({ on }) => useListeningTime(on, log), { initialProps: { on: playing } });
  };
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  it("counts only while playing, adds short clips up and sends the rest when the page is left", () => {
    const { rerender, unmount } = start(true);
    wait(4000);
    rerender({ on: false });
    wait(60_000);
    expect(log).not.toHaveBeenCalled();
    rerender({ on: true });
    wait(3000);
    unmount();
    expect(log.mock.calls).toEqual([[7000]]);
  });
  it("sends every half minute of a long chapter", () => {
    start(true);
    wait(65_000);
    expect(log.mock.calls).toEqual([[30_000], [30_000]]);
  });
  it("does not count the hours a computer slept while the sound was on", () => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(0);
    start(true);
    clock.mockReturnValue(8 * 60 * 60 * 1000);
    act(() => vi.advanceTimersToNextTimer());
    expect(log.mock.calls).toEqual([[120_000]]);
    clock.mockRestore();
  });
  it("a failed send breaks nothing", async () => {
    log.mockRejectedValueOnce(new Error("offline"));
    start(true);
    log.mockRejectedValueOnce(new Error("offline"));
    await act(() => vi.advanceTimersByTimeAsync(31_000));
    expect(log).toHaveBeenCalledTimes(1);
  });
});
