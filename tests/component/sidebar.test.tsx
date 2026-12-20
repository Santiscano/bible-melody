import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MobileMenu, SidebarNav } from "@/components/nav/Sidebar";
import { groupByBook, type Book } from "@/lib/library";
import { controlOwnsKey } from "@/lib/media";
import type { SongLink } from "@/schemas/content";

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

const books = groupByBook([
  { versionId: "TEST", ref: "JHN.1", title: "Juan 1" },
  { versionId: "TEST", ref: "JHN.2", title: "Juan 2" },
  { versionId: "TEST", ref: "ACT.1", title: "Hechos 1" },
]);
const show = (
  View: typeof SidebarNav,
  list: Book[] | null = books,
  songs: SongLink[] | null = [],
) => act(async () => render(<View books={Promise.resolve(list)} songs={Promise.resolve(songs)} />));
const link = (name: string) => screen.queryByRole("link", { name });

beforeEach(() => {
  pathname = "/";
  // jsdom has no modal dialogs
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(cleanup);

describe("S-022 sidebar", () => {
  it("AC1 AC2 lists every section, one entry per book, and marks the current page", async () => {
    await show(SidebarNav);
    expect(link("Inicio")?.getAttribute("aria-current")).toBe("page");
    expect(link("Repasar")?.getAttribute("href")).toBe("/review");
    expect(link("Juan")?.getAttribute("href")).toBe("/bible/TEST/JHN");
    expect(link("Hechos")).toBeTruthy();
  });
  it("AC1 shows the chapters of the book being read, with the current one marked", async () => {
    pathname = "/read/TEST/JHN.2";
    await show(SidebarNav);
    expect(link("Juan 2")?.getAttribute("aria-current")).toBe("page");
    expect(link("Juan 1")?.hasAttribute("aria-current")).toBe(false);
    expect(link("Hechos 1")).toBeNull();
    expect(link("Inicio")?.hasAttribute("aria-current")).toBe(false);
  });
  it("AC2 opens and closes a submenu", async () => {
    await show(SidebarNav);
    const bible = screen.getByRole("button", { name: "Biblia" });
    expect(bible.getAttribute("aria-expanded")).toBe("true");
    await userEvent.click(bible);
    expect(bible.getAttribute("aria-expanded")).toBe("false");
    expect(link("Juan")).toBeNull();
    await userEvent.click(bible);
    expect(link("Juan")).toBeTruthy();
  });
  it("AC1 still marks the place when its submenu is closed", async () => {
    pathname = "/read/TEST/JHN.2";
    await show(SidebarNav);
    expect(link("Juan")?.getAttribute("aria-current")).toBe("true");
    const bible = screen.getByRole("button", { name: "Biblia" });
    expect(bible.hasAttribute("aria-current")).toBe(false);
    await userEvent.click(bible);
    expect(bible.getAttribute("aria-current")).toBe("true");
  });
  it("shows the rest of the menu while the books load, or if they fail", async () => {
    render(<SidebarNav books={new Promise(() => {})} songs={new Promise(() => {})} />);
    expect(link("Repasar")).toBeTruthy();
    cleanup();
    await show(SidebarNav, null);
    expect(screen.getByText(/No se pudieron cargar los libros/)).toBeTruthy();
    cleanup();
    await show(SidebarNav, []);
    expect(screen.getByText("Todavía no hay libros.")).toBeTruthy();
  });
  it("AC4 says there are no songs yet", async () => {
    await show(SidebarNav);
    expect(screen.getByText("Todavía no hay canciones.")).toBeTruthy();
  });
  it("S-011 AC5 lists one entry per song and marks the current one", async () => {
    pathname = "/songs/AAAAAAAAAAA";
    const songs = [
      { title: "Test Song", href: "/songs/AAAAAAAAAAA" },
      { title: "Other Song", href: "/songs/BBBBBBBBBBB" },
    ];
    await show(SidebarNav, books, songs);
    expect(link("Test Song")?.getAttribute("aria-current")).toBe("page");
    expect(link("Other Song")?.hasAttribute("aria-current")).toBe(false);
    expect(screen.queryByText("Todavía no hay canciones.")).toBeNull();
    cleanup();
    await show(SidebarNav, books, null);
    expect(screen.getByText(/No se pudieron cargar las canciones/)).toBeTruthy();
  });
});

describe("S-022 AC3 phone menu", () => {
  const dialog = () => document.querySelector("dialog")!;
  const open = async () => {
    await show(MobileMenu);
    expect(dialog().open).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Abrir menú" }));
    expect(dialog().open).toBe(true);
  };
  it("opens and closes with its buttons", async () => {
    await open();
    await userEvent.click(within(dialog()).getByRole("button", { name: "Cerrar menú" }));
    expect(dialog().open).toBe(false);
  });
  it("closes when touching outside, not when touching inside", async () => {
    await open();
    fireEvent.click(within(dialog()).getByText("Todavía no hay canciones."));
    expect(dialog().open).toBe(true);
    fireEvent.click(dialog());
    expect(dialog().open).toBe(false);
  });
  it("closes after choosing a page, even the current one", async () => {
    await open();
    const home = within(dialog()).getByRole("link", { name: "Inicio" });
    home.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(home);
    expect(dialog().open).toBe(false);
  });
  it("AC5 keeps its keys away from the player", async () => {
    await open();
    const seen: boolean[] = [];
    const listen = (e: KeyboardEvent) => seen.push(controlOwnsKey(e));
    window.addEventListener("keydown", listen);
    fireEvent.keyDown(within(dialog()).getByRole("link", { name: "Juan" }), { key: "s" });
    fireEvent.keyDown(document.body, { key: "s" });
    dialog().close();
    fireEvent.keyDown(document.body, { key: "s" });
    window.removeEventListener("keydown", listen);
    expect(seen).toEqual([true, true, false]);
  });
});

describe("S-038 sidebar link to add a song", () => {
  it("AC1 always offers 'Agregar canción' at the end of Canciones: with songs, none, or a failed list", async () => {
    const songs = [{ title: "Test Song", href: "/songs/AAAAAAAAAAA" }];
    for (const list of [songs, [], null] as (SongLink[] | null)[]) {
      await show(SidebarNav, books, list);
      expect(link("Agregar canción")?.getAttribute("href")).toBe("/songs/new");
      cleanup();
    }
  });
  it("AC1 is marked as the current page on /songs/new", async () => {
    pathname = "/songs/new";
    await show(SidebarNav, books, []);
    expect(link("Agregar canción")?.getAttribute("aria-current")).toBe("page");
  });
});
