// S-038 AC8 + S-018 AC7: the two pages and the "no disponible" message (the gate's page side).
// S-018 replaced the env flag of S-038 AC10 with the role: `getSongsAddAccess()` is the stand-in below.
import { cleanup, render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SongsNewPage from "@/app/(app)/songs/new/page";
import { NewSongContent } from "@/app/(app)/songs/new/NewSongContent";
import SongsNewProgressPage from "@/app/(app)/songs/new/[id]/page";
import { SongProgressContent } from "@/app/(app)/songs/new/[id]/SongProgressContent";
import { SongsAddUnavailable } from "@/components/songs/SongsAddUnavailable";
import type { SongProgress } from "@/schemas/songs";
import { requirePageUser } from "@/server/auth/session";
import { loadPasteContent } from "../helpers/paste";

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  connection: async () => {},
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => "/songs/new",
}));
// The pages only wire things up: the database and the actions are not under test here.
vi.mock("@/app/(app)/songs/new/actions", () => ({ addSongAction: vi.fn() }));
vi.mock("@/app/(app)/songs/new/paste/actions", () => ({
  checkPastedSongAction: vi.fn(),
  savePastedSongAction: vi.fn(),
}));
vi.mock("@/app/(app)/songs/new/[id]/actions", () => ({
  retrySongAction: vi.fn(),
  retryTranslationAction: vi.fn(),
}));
// The session and the gate are stand-ins: the pages only wire them up (the logic is in auth-session.test.ts).
const access = vi.fn<() => Promise<"admin" | "forbidden" | "unauthenticated">>();
vi.mock("@/server/auth/songs-add-gate", () => ({ getSongsAddAccess: () => access() }));
vi.mock("@/server/auth/session", () => ({
  requirePageUser: vi.fn(async () => ({ id: "u1", email: "a@example.test", role: "admin" })),
  getCurrentUser: vi.fn(async () => ({ id: "u1", email: "a@example.test", role: "admin" })),
}));
const getSongProgress = vi.fn<(id: string) => Promise<SongProgress>>();
vi.mock("@/server/services/songs/progress", () => ({
  getSongProgress: (id: string) => getSongProgress(id),
}));

const UNAVAILABLE = "Agregar canciones desde el navegador no está disponible en este equipo.";
const ID = "abcDEF12_-x";

beforeEach(() => {
  access.mockReset();
  access.mockResolvedValue("admin");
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

describe("S-018 AC7 the pages follow the role", () => {
  it("AC7 a user with role `user`: the form page shows only the message", async () => {
    access.mockResolvedValue("forbidden");
    const { container } = await formPage();
    expect(screen.getByText(UNAVAILABLE)).toBeTruthy();
    expect(container.querySelector("form, input, textarea")).toBeNull();
    expect(screen.queryByLabelText(/Enlace de YouTube/)).toBeNull();
  });
  it("AC7 a user with role `user`: the progress page shows only the message and never reads the song", async () => {
    access.mockResolvedValue("forbidden");
    getSongProgress.mockResolvedValue({ step: "published", songId: ID, href: `/songs/${ID}` });
    const { container } = await progressPage(ID);
    expect(screen.getByText(UNAVAILABLE)).toBeTruthy();
    expect(getSongProgress).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: "Abrir canción" })).toBeNull();
    expect(container.textContent).not.toContain("Lista");
  });
  it("AC8 the SONGS_ADD_FROM_BROWSER variable has no effect on the pages", async () => {
    for (const value of [undefined, "yes", "no"]) {
      vi.stubEnv("SONGS_ADD_FROM_BROWSER", value);
      access.mockResolvedValue("forbidden");
      cleanup();
      await formPage();
      expect(screen.getByText(UNAVAILABLE)).toBeTruthy();
      cleanup();
      access.mockResolvedValue("admin");
      await formPage();
      expect(screen.getByLabelText(/Enlace de YouTube/)).toBeTruthy();
    }
  });
});

describe("S-038 the form page", () => {
  it("keeps request-time rendering behind a Suspense boundary", () => {
    expect(SongsNewPage({ searchParams: Promise.resolve({}) })).toMatchObject({
      type: Suspense,
      props: { children: { type: NewSongContent }, fallback: expect.anything() },
    });
  });

  it("AC1 AC7 for an admin it shows the title and the form", async () => {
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

describe("S-046 AC1 AC11 the way to paste the lyrics", () => {
  const pastePage = async (search: Record<string, string> = {}) => {
    const { PasteSongContent } = await loadPasteContent();
    return render(await PasteSongContent({ searchParams: Promise.resolve(search) }));
  };
  const link = () => screen.getByRole("link", { name: "Pegar la letra" });

  it("AC1 the add-song page links to it, carrying the video when there is one", async () => {
    await formPage();
    expect(link().getAttribute("href")).toBe("/songs/new/paste");
    cleanup();
    await formPage({ v: ID });
    expect(link().getAttribute("href")).toBe(`/songs/new/paste?v=${ID}`);
  });
  it("AC1 an admin gets the form, with the link prefilled from ?v=", async () => {
    await pastePage({ v: ID });
    expect(screen.getByRole("heading", { name: "Pegar la letra", level: 1 })).toBeTruthy();
    expect((screen.getByLabelText(/Enlace de YouTube/) as HTMLInputElement).value).toBe(
      `https://www.youtube.com/watch?v=${ID}`,
    );
    expect(screen.getByLabelText(/Letra en inglés/)).toBeTruthy();
    expect(screen.queryByText(UNAVAILABLE)).toBeNull();
  });
  it("AC1 an invalid ?v= prefills nothing", async () => {
    await pastePage({ v: "../etc/passwd" });
    expect((screen.getByLabelText(/Enlace de YouTube/) as HTMLInputElement).value).toBe("");
  });
  it("AC11 a `user` sees only 'no disponible': no form and no link to it", async () => {
    access.mockResolvedValue("forbidden");
    const { container } = await pastePage();
    expect(screen.getByText(UNAVAILABLE)).toBeTruthy();
    expect(container.querySelector("form, input, textarea, button")).toBeNull();
    cleanup();
    await formPage();
    expect(screen.queryByRole("link", { name: "Pegar la letra" })).toBeNull();
  });
  it("AC11 a visitor without a session is sent away before anything is shown", async () => {
    vi.mocked(requirePageUser).mockRejectedValueOnce(new Error("NEXT_REDIRECT"));
    await expect(pastePage()).rejects.toThrow("NEXT_REDIRECT");
  });
});
