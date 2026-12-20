// S-038 T1: the progress view (client component). One step at a time, Spanish copy, no loops.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SongProgressView } from "@/components/songs/SongProgressView";
import type { SongFailureReason, SongProgress, SongTranslationReason } from "@/schemas/songs";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }), usePathname: () => "/" }));

const ID = "abcDEF12_-x";
const NOW = new Date("2026-12-19T20:00:00.000Z");
const LYRICS = ["Lantern on the quiet shore", "Un farol en la orilla tranquila", "Invented"];

type Result = { ok: true; progress: SongProgress } | { ok: false; code: string };
const retryAction = vi.fn<(id: string) => Promise<Result>>();
const retryTranslationAction = vi.fn<(id: string) => Promise<Result>>();

function show(progress: SongProgress, extra: { existing?: boolean } = {}) {
  const ui = (p: SongProgress) => (
    <SongProgressView
      progress={p}
      existing={extra.existing}
      retryAction={retryAction}
      retryTranslationAction={retryTranslationAction}
    />
  );
  const view = render(ui(progress));
  return { ...view, update: (p: SongProgress) => view.rerender(ui(p)) };
}
const status = () => screen.getByRole("status");
const button = (name: string) => screen.queryByRole("button", { name }) as HTMLButtonElement | null;

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["Date", "setTimeout", "clearTimeout", "setInterval", "clearInterval"],
  });
  vi.setSystemTime(NOW);
  refresh.mockReset();
  retryAction.mockReset();
  retryTranslationAction.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const tick = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const click = (el: Element) => act(async () => void fireEvent.click(el));

const STEP_TEXTS = [
  "Buscando la letra…",
  "Traduciendo al español…",
  "Esperando la traducción",
  "Lista",
];

describe("S-038 AC3 one clear step at a time", () => {
  it.each([
    [{ step: "fetching", songId: ID }, "Buscando la letra…"],
    [{ step: "translating", songId: ID }, "Traduciendo al español…"],
    [{ step: "waiting", songId: ID, translatorConfigured: false }, "Esperando la traducción"],
    [{ step: "published", songId: ID, href: `/songs/${ID}` }, "Lista"],
  ] as [SongProgress, string][])("AC3 %o shows only %s", (progress, text) => {
    show(progress);
    expect(status().textContent).toContain(text);
    expect(status().getAttribute("aria-live")).toBe("polite");
    for (const other of STEP_TEXTS.filter((t) => t !== text))
      expect(screen.queryByText(other)).toBeNull();
  });
  it("AC3 published shows 'Abrir canción' to the song page; other steps do not", () => {
    show({ step: "published", songId: ID, href: `/songs/${ID}` });
    expect(screen.getByRole("link", { name: "Abrir canción" }).getAttribute("href")).toBe(
      `/songs/${ID}`,
    );
    cleanup();
    for (const p of [
      { step: "fetching", songId: ID },
      { step: "translating", songId: ID },
      { step: "waiting", songId: ID, translatorConfigured: false },
    ] as SongProgress[]) {
      show(p);
      expect(screen.queryByRole("link", { name: "Abrir canción" })).toBeNull();
      cleanup();
    }
  });
  it("AC3 the step moves on when the server sends the next one", () => {
    const view = show({ step: "fetching", songId: ID });
    view.update({ step: "translating", songId: ID });
    expect(status().textContent).toContain("Traduciendo al español…");
    view.update({ step: "published", songId: ID, href: `/songs/${ID}` });
    expect(status().textContent).toContain("Lista");
  });
  it("AC3 no lyric, Spanish line or provider text is in the page in any step", () => {
    const steps: SongProgress[] = [
      { step: "fetching", songId: ID },
      { step: "translating", songId: ID },
      { step: "waiting", songId: ID, reason: "translationInvalid", translatorConfigured: true },
      { step: "failed", songId: ID, reason: "internalError", canRetry: true },
      { step: "published", songId: ID, href: `/songs/${ID}` },
    ];
    for (const p of steps) {
      const { container } = show(p);
      for (const text of LYRICS) expect(container.textContent).not.toContain(text);
      cleanup();
    }
  });
  it("AC7 'existing' adds one line saying the song was already there, in any state", () => {
    show({ step: "published", songId: ID, href: `/songs/${ID}` }, { existing: true });
    expect(screen.getByText("Esta canción ya estaba agregada")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Abrir canción" })).toBeTruthy();
    cleanup();
    show({ step: "waiting", songId: ID, translatorConfigured: false }, { existing: true });
    expect(screen.getByText("Esta canción ya estaba agregada")).toBeTruthy();
    expect(status().textContent).toContain("Esperando la traducción");
    cleanup();
    show({ step: "fetching", songId: ID });
    expect(screen.queryByText("Esta canción ya estaba agregada")).toBeNull();
  });
});

describe("S-038 AC3 AC6 polling", () => {
  it.each(["fetching", "translating"] as const)(
    "AC3 refreshes every 3 s while %s, never faster",
    async (step) => {
      show({ step, songId: ID });
      await tick(2_900);
      expect(refresh).not.toHaveBeenCalled();
      await tick(200);
      expect(refresh).toHaveBeenCalledTimes(1);
      await tick(3_000);
      expect(refresh).toHaveBeenCalledTimes(2);
    },
  );
  it.each([
    [{ step: "waiting", songId: ID, translatorConfigured: false }],
    [{ step: "waiting", songId: ID, reason: "translatorUnavailable", translatorConfigured: true }],
    [{ step: "failed", songId: ID, reason: "videoUnavailable", canRetry: true }],
    [{ step: "published", songId: ID, href: `/songs/${ID}` }],
    [{ step: "notFound" }],
  ] as [SongProgress][])("AC6 %o never refreshes by itself", async (progress) => {
    show(progress);
    await tick(60_000);
    expect(refresh).not.toHaveBeenCalled();
  });
  it("AC3 stops as soon as the step is no longer running", async () => {
    const view = show({ step: "fetching", songId: ID });
    await tick(3_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    view.update({ step: "published", songId: ID, href: `/songs/${ID}` });
    await tick(30_000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
  it("AC3 stops on unmount", async () => {
    const view = show({ step: "translating", songId: ID });
    await tick(3_000);
    view.unmount();
    await tick(30_000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
  it("AC3 gives up after 10 minutes and offers 'Actualizar' (one manual refresh per click)", async () => {
    show({ step: "translating", songId: ID });
    expect(button("Actualizar")).toBeNull();
    await tick(10 * 60_000 + 3_000);
    const seen = refresh.mock.calls.length;
    expect(seen).toBeGreaterThan(0);
    expect(seen).toBeLessThanOrEqual(201);
    await tick(60_000);
    expect(refresh).toHaveBeenCalledTimes(seen);
    await click(button("Actualizar")!);
    expect(refresh).toHaveBeenCalledTimes(seen + 1);
  });
  it("AC6 polling and timers never call a retry action", async () => {
    show({ step: "translating", songId: ID });
    await tick(11 * 60_000);
    expect(retryAction).not.toHaveBeenCalled();
    expect(retryTranslationAction).not.toHaveBeenCalled();
  });
});

describe("S-038 AC5 failure reasons in Spanish", () => {
  const rows: [SongFailureReason, string][] = [
    ["lyricsNotFound", "No encontramos la letra con ese ID de LRCLIB"],
    ["lyricsUnavailable", "LRCLIB está ocupado, intenta más tarde"],
    ["videoUnavailable", "El video no está disponible"],
    ["interrupted", "La búsqueda se interrumpió"],
    ["internalError", "Algo falló en el servidor"],
  ];
  it.each(rows)("AC5 %s -> %s, never the raw code", (reason, text) => {
    const { container } = show({
      step: "failed",
      songId: ID,
      reason,
      canRetry: reason !== "lyricsNotFound",
    });
    expect(status().textContent).toContain(text);
    expect(container.textContent).not.toContain(reason);
    for (const raw of ["Error", "stack", "undefined", "[object"])
      expect(container.textContent).not.toContain(raw);
  });
  it.each(rows.filter(([r]) => r !== "lyricsNotFound"))(
    "AC5 %s offers 'Intentar de nuevo' and not 'Probar con otro ID'",
    (reason) => {
      show({ step: "failed", songId: ID, reason, canRetry: true });
      expect(button("Intentar de nuevo")).toBeTruthy();
      expect(screen.queryByRole("link", { name: "Probar con otro ID" })).toBeNull();
    },
  );
  it("AC5 lyricsNotFound offers 'Probar con otro ID' to the form with the video prefilled, no retry", () => {
    show({ step: "failed", songId: ID, reason: "lyricsNotFound", canRetry: false });
    expect(screen.getByRole("link", { name: "Probar con otro ID" }).getAttribute("href")).toBe(
      `/songs/new?v=${ID}`,
    );
    expect(button("Intentar de nuevo")).toBeNull();
  });
  it("AC5 'Intentar de nuevo' asks once with the song id and goes back to the progress state", async () => {
    let finish!: (r: Result) => void;
    retryAction.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    show({ step: "failed", songId: ID, reason: "videoUnavailable", canRetry: true });
    await click(button("Intentar de nuevo")!);
    const again = button("Intentar de nuevo");
    if (again) await click(again); // a second click while it runs
    expect(retryAction).toHaveBeenCalledTimes(1);
    expect(retryAction).toHaveBeenCalledWith(ID);
    await act(async () => finish({ ok: true, progress: { step: "fetching", songId: ID } }));
    expect(status().textContent).toContain("Buscando la letra…");
    expect(button("Intentar de nuevo")).toBeNull();
  });
  it("AC5 a failed retry says so in plain Spanish and keeps the retry available", async () => {
    retryAction.mockResolvedValue({ ok: false, code: "serverError" });
    show({ step: "failed", songId: ID, reason: "internalError", canRetry: true });
    await click(button("Intentar de nuevo")!);
    expect(screen.getByText("No se pudo completar. Intenta de nuevo.")).toBeTruthy();
    expect(button("Intentar de nuevo")!.disabled).toBe(false);
    expect(document.body.textContent).not.toContain("serverError");
  });
});

describe("S-038 AC6 waiting for the translation", () => {
  const reasons: SongTranslationReason[] = [
    "translationInvalid",
    "translatorQuotaExceeded",
    "translatorUnavailable",
    "translatorDailyCapReached",
    "translationInterrupted",
  ];
  const line = () => screen.getByTestId("waiting-reason").textContent ?? "";

  it("AC6 each reason, and 'no translator', gets its own one-line explanation, never a raw code", () => {
    const seen = new Set<string>();
    for (const reason of reasons) {
      const { container } = show({
        step: "waiting",
        songId: ID,
        reason,
        translatorConfigured: true,
      });
      expect(status().textContent).toContain("Esperando la traducción");
      expect(line().trim().length).toBeGreaterThan(10);
      expect(container.textContent).not.toContain(reason);
      seen.add(line());
      cleanup();
    }
    show({ step: "waiting", songId: ID, translatorConfigured: false });
    expect(line()).toMatch(/traductor autom/i);
    seen.add(line());
    expect(seen.size).toBe(reasons.length + 1);
  });
  it("AC6 'Reintentar traducción' is offered with a translator, and not without one", () => {
    show({
      step: "waiting",
      songId: ID,
      reason: "translatorUnavailable",
      translatorConfigured: true,
    });
    expect(button("Reintentar traducción")!.disabled).toBe(false);
    cleanup();
    show({ step: "waiting", songId: ID, translatorConfigured: false });
    expect(button("Reintentar traducción")).toBeNull();
  });
  it("AC6 one click asks once and returns to the progress state; a second click is ignored", async () => {
    let finish!: (r: Result) => void;
    retryTranslationAction.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    show({ step: "waiting", songId: ID, reason: "translationInvalid", translatorConfigured: true });
    await click(button("Reintentar traducción")!);
    const again = button("Reintentar traducción");
    if (again) await click(again);
    expect(retryTranslationAction).toHaveBeenCalledTimes(1);
    expect(retryTranslationAction).toHaveBeenCalledWith(ID);
    await act(async () => finish({ ok: true, progress: { step: "translating", songId: ID } }));
    expect(status().textContent).toContain("Traduciendo al español…");
    expect(button("Reintentar traducción")).toBeNull();
    // it polls again now that something is running
    await tick(3_000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });
  it("AC6 with retryAfter the retry stays disabled until then and says when", async () => {
    const retryAfter = new Date(NOW.getTime() + 37_000).toISOString();
    show({
      step: "waiting",
      songId: ID,
      reason: "translatorQuotaExceeded",
      translatorConfigured: true,
      retryAfter,
    });
    expect(screen.getByText(/Puedes reintentar después de las/)).toBeTruthy();
    expect(button("Reintentar traducción")!.disabled).toBe(true);
    await click(button("Reintentar traducción")!);
    expect(retryTranslationAction).not.toHaveBeenCalled();

    await tick(36_000);
    expect(button("Reintentar traducción")!.disabled).toBe(true);
    await tick(2_000);
    expect(button("Reintentar traducción")!.disabled).toBe(false);
    // the timer only re-enabled the button: it never asked for an attempt
    expect(retryTranslationAction).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
  it("AC6 a retryAfter already in the past does not block the button", () => {
    show({
      step: "waiting",
      songId: ID,
      reason: "translatorQuotaExceeded",
      translatorConfigured: true,
      retryAfter: new Date(NOW.getTime() - 1_000).toISOString(),
    });
    expect(button("Reintentar traducción")!.disabled).toBe(false);
  });
  it("AC6 a new retryAfter already in the past (but after mount) does not block the button", async () => {
    const view = show({
      step: "waiting",
      songId: ID,
      reason: "translatorUnavailable",
      translatorConfigured: true,
    });
    await tick(5_000);
    view.update({
      step: "waiting",
      songId: ID,
      reason: "translatorQuotaExceeded",
      translatorConfigured: true,
      retryAfter: new Date(NOW.getTime() + 2_000).toISOString(),
    });
    await tick(0);
    expect(button("Reintentar traducción")!.disabled).toBe(false);
    expect(retryTranslationAction).not.toHaveBeenCalled();
  });
  it("AC6 a refused retry shows a plain message and keeps the page", async () => {
    retryTranslationAction.mockResolvedValue({ ok: false, code: "serverError" });
    show({ step: "waiting", songId: ID, reason: "translationInvalid", translatorConfigured: true });
    await click(button("Reintentar traducción")!);
    expect(screen.getByText("No se pudo completar. Intenta de nuevo.")).toBeTruthy();
    expect(status().textContent).toContain("Esperando la traducción");
  });
  it("AC6 an answer that is still waiting (too early) shows that state with its new time", async () => {
    const retryAfter = new Date(NOW.getTime() + 90_000).toISOString();
    retryTranslationAction.mockResolvedValue({
      ok: true,
      progress: {
        step: "waiting",
        songId: ID,
        reason: "translatorQuotaExceeded",
        translatorConfigured: true,
        retryAfter,
      },
    });
    show({
      step: "waiting",
      songId: ID,
      reason: "translatorUnavailable",
      translatorConfigured: true,
    });
    await click(button("Reintentar traducción")!);
    expect(button("Reintentar traducción")!.disabled).toBe(true);
    expect(within(document.body).getByText(/Puedes reintentar después de las/)).toBeTruthy();
  });
});
