// S-038 AC8 + AC10: the two pages and the "no disponible" message (the gate's page side).
import { cleanup, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SongsNewPage from "@/app/songs/new/page";
import { NewSongContent } from "@/app/songs/new/NewSongContent";
import SongsNewProgressPage from "@/app/songs/new/[id]/page";
import { SongProgressContent } from "@/app/songs/new/[id]/SongProgressContent";
import { SongsAddUnavailable } from "@/components/songs/SongsAddUnavailable";
import type { SongProgress } from "@/schemas/songs";

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  connection: async () => {},
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => "/songs/new",
}));
// The pages only wire things up: the database and the actions are not under test here.
vi.mock("@/app/songs/new/actions", () => ({ addSongAction: vi.fn() }));
vi.mock("@/app/songs/new/[id]/actions", () => ({
  retrySongAction: vi.fn(),
  retryTranslationAction: vi.fn(),
}));
const getSongProgress = vi.fn<(id: string) => Promise<SongProgress>>();
vi.mock("@/server/services/songs/progress", () => ({
  getSongProgress: (id: string) => getSongProgress(id),
}));

const UNAVAILABLE = "Agregar canciones desde el navegador no está disponible en este equipo.";
const ID = "abcDEF12_-x";

beforeEach(() => {
  vi.stubEnv("SONGS_ADD_FROM_BROWSER", "yes");
  getSongProgress.mockReset();
  getSongProgress.mockResolvedValue({ step: "notFound" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

const formPage = async (search: Record<string, string> = {}) =>
  render(await NewSongContent({ searchParams: Promise.resolve(search) }));
const progressPage = async (id: string, search: Record<string, string> = {}) =>
  render(
    await SongProgressContent({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve(search),
    }),
  );

describe("S-038 AC10 the unavailable message", () => {
  it("AC10 says it is not available and has no form", () => {
    const { container } = render(<SongsAddUnavailable />);
    expect(screen.getByText(UNAVAILABLE)).toBeTruthy();
    expect(container.querySelector("form, input, textarea, button")).toBeNull();
  });
});

describe("S-038 AC10 the pages follow the gate", () => {
  it.each([undefined, "", "no", "Yes", "true"])(
    "AC10 flag %j: the form page shows only the message",
    async (value) => {
      vi.stubEnv("SONGS_ADD_FROM_BROWSER", value);
      const { container } = await formPage();
      expect(screen.getByText(UNAVAILABLE)).toBeTruthy();
      expect(container.querySelector("form, input, textarea")).toBeNull();
      expect(screen.queryByLabelText(/Enlace de YouTube/)).toBeNull();
    },
  );
  it.each([undefined, "no"])(
    "AC10 flag %j: the progress page shows only the message and never reads the song",
    async (value) => {
      vi.stubEnv("SONGS_ADD_FROM_BROWSER", value);
      getSongProgress.mockResolvedValue({ step: "published", songId: ID, href: `/songs/${ID}` });
      const { container } = await progressPage(ID);
      expect(screen.getByText(UNAVAILABLE)).toBeTruthy();
      expect(getSongProgress).not.toHaveBeenCalled();
      expect(screen.queryByRole("link", { name: "Abrir canción" })).toBeNull();
      expect(container.textContent).not.toContain("Lista");
    },
  );
});

describe("S-038 the form page", () => {
  it("keeps request-time rendering behind a Suspense boundary", () => {
    expect(SongsNewPage({ searchParams: Promise.resolve({}) })).toMatchObject({
      type: Suspense,
      props: { children: { type: NewSongContent }, fallback: expect.anything() },
    });
  });

  it("AC1 with the flag on it shows the title and the form", async () => {
    await formPage();
    expect(screen.getByRole("heading", { name: "Agregar canción", level: 1 })).toBeTruthy();
    expect(screen.getByLabelText(/Enlace de YouTube/)).toBeTruthy();
    expect(screen.getByLabelText(/ID de LRCLIB/)).toBeTruthy();
    expect(screen.queryByText(UNAVAILABLE)).toBeNull();
  });
  it("AC5 ?v=<video id> prefills the YouTube link (after a lyricsNotFound)", async () => {
    await formPage({ v: ID });
    const input = screen.getByLabelText(/Enlace de YouTube/) as HTMLInputElement;
    expect(input.value).toContain(ID);
    expect(input.value).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=/);
  });
  it.each(["abc", "../etc/passwd", "<script>", `${ID}x`])(
    "AC5 an invalid ?v=%j prefills nothing",
    async (v) => {
      await formPage({ v });
      expect((screen.getByLabelText(/Enlace de YouTube/) as HTMLInputElement).value).toBe("");
    },
  );
});

describe("S-038 AC8 coming back to a song", () => {
  it("keeps request-time rendering behind a Suspense boundary", () => {
    expect(
      SongsNewProgressPage({
        params: Promise.resolve({ id: "x" }),
        searchParams: Promise.resolve({}),
      }),
    ).toMatchObject({
      type: Suspense,
      props: { children: { type: SongProgressContent }, fallback: expect.anything() },
    });
  });

  it("AC8 shows the state the server has, by the song's id", async () => {
    getSongProgress.mockResolvedValue({ step: "translating", songId: ID });
    await progressPage(ID);
    expect(getSongProgress).toHaveBeenCalledWith(ID);
    expect(screen.getByRole("status").textContent).toContain("Traduciendo al español…");
  });
  it("AC8 an unknown or invalid id says so and links to the form", async () => {
    await progressPage("ZZZZZZZZZZZ");
    expect(screen.getByText("No encontramos esta canción")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Agregar una canción" }).getAttribute("href")).toBe(
      "/songs/new",
    );
    cleanup();
    await progressPage("abc");
    expect(screen.getByText("No encontramos esta canción")).toBeTruthy();
  });
  it("AC7 ?existing=1 adds the 'already added' line over the current state", async () => {
    getSongProgress.mockResolvedValue({ step: "published", songId: ID, href: `/songs/${ID}` });
    await progressPage(ID, { existing: "1" });
    expect(screen.getByText("Esta canción ya estaba agregada")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Abrir canción" }).getAttribute("href")).toBe(
      `/songs/${ID}`,
    );
  });
  it("AC7 without ?existing=1 there is no such line", async () => {
    getSongProgress.mockResolvedValue({ step: "published", songId: ID, href: `/songs/${ID}` });
    await progressPage(ID);
    expect(screen.queryByText("Esta canción ya estaba agregada")).toBeNull();
  });
  it("AC8 a translation that waits shows its explanation after a reload (state from the server)", async () => {
    getSongProgress.mockResolvedValue({
      step: "waiting",
      songId: ID,
      reason: "translatorUnavailable",
      translatorConfigured: true,
    });
    await progressPage(ID);
    expect(screen.getByRole("status").textContent).toContain("Esperando la traducción");
    expect(screen.getByTestId("waiting-reason")).toBeTruthy();
  });
});
