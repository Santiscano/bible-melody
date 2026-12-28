import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MobileMenu, SidebarNav } from "@/components/nav/Sidebar";
import { groupByBook, type Book } from "@/lib/library";
import { controlOwnsKey } from "@/lib/media";
import type { ArtistSongs } from "@/schemas/content";

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));
// S-018: "Cerrar sesión" is a form bound to a Server Action; the action itself is tested elsewhere.
vi.mock("@/app/login/actions", () => ({ logoutAction: vi.fn() }));

const admin = { id: "u1", email: "admin@example.test", role: "admin" as const };
const plainUser = { id: "u2", email: "ana@example.test", role: "user" as const };

const books = groupByBook([
  { versionId: "TEST", ref: "JHN.1", title: "Juan 1" },
  { versionId: "TEST", ref: "JHN.2", title: "Juan 2" },
  { versionId: "TEST", ref: "ACT.1", title: "Hechos 1" },
]);
const show = (
  View: typeof SidebarNav,
  list: Book[] | null = books,
  songs: ArtistSongs[] | null = [],
  viewer: typeof admin | typeof plainUser = admin,
) =>
  act(async () =>
    render(<View books={Promise.resolve(list)} songs={Promise.resolve(songs)} viewer={viewer} />),
  );
const song = (title: string, id: string, artist = "TAYA") => ({
  title,
  artist,
  href: `/songs/${id}`,
});
const groups: ArtistSongs[] = [
  {
    key: "taya",
    name: "TAYA",
    songs: [song("Other Song", "BBBBBBBBBBB"), song("Test Song", "AAAAAAAAAAA")],
  },
  { key: "zed", name: "Zed", songs: [song("Zed Song", "ZZZZZZZZZZZ", "Zed")] },
];
const artist = (name: string) => screen.getByRole("button", { name });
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
});

describe("S-041 testaments in the menu", () => {
  const both = groupByBook([
    { versionId: "TEST", ref: "ROM.1", title: "Romanos 1" },
    { versionId: "TEST", ref: "PSA.1", title: "Salmo 1", bookTitle: "Salmos" },
    { versionId: "TEST", ref: "JHN.1", title: "Juan 1" },
  ]);
  const group = (name: string) => screen.queryByRole("button", { name });
  it("AC1 lists the books under their testament, in the order of the Bible", async () => {
    await show(SidebarNav, both);
    const titles = (name: string) =>
      within(document.getElementById(group(name)!.getAttribute("aria-controls")!)!)
        .getAllByRole("link")
        .map((a) => a.textContent);
    expect(titles("Antiguo Testamento")).toEqual(["Salmos"]);
    expect(titles("Nuevo Testamento")).toEqual(["Juan", "Romanos"]);
  });
  it("AC1 closes one testament without touching the other, and marks the place", async () => {
    pathname = "/read/TEST/JHN.1";
    await show(SidebarNav, both);
    await userEvent.click(group("Nuevo Testamento")!);
    expect(link("Juan")).toBeNull();
    expect(link("Salmos")).toBeTruthy();
    expect(group("Nuevo Testamento")!.getAttribute("aria-expanded")).toBe("false");
    expect(group("Nuevo Testamento")!.getAttribute("aria-current")).toBe("true");
    expect(group("Antiguo Testamento")!.hasAttribute("aria-current")).toBe(false);
  });
  it("AC1 does not show a testament without books", async () => {
    await show(SidebarNav);
    expect(group("Nuevo Testamento")).toBeTruthy();
    expect(group("Antiguo Testamento")).toBeNull();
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
    for (const list of [groups, [], null] as (ArtistSongs[] | null)[]) {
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

describe("S-040 songs grouped by artist", () => {
  it("AC1 AC7 lists one collapsed entry per artist on a non-song page, with no song title", async () => {
    await show(SidebarNav, books, groups);
    expect(artist("TAYA").getAttribute("aria-expanded")).toBe("false");
    expect(artist("Zed").getAttribute("aria-expanded")).toBe("false");
    expect(link("Test Song")).toBeNull();
    expect(link("Zed Song")).toBeNull();
    expect(screen.queryByText("Todavía no hay canciones.")).toBeNull();
  });
  it("AC7 leaves every artist collapsed on a Bible chapter", async () => {
    pathname = "/read/TEST/JHN.2";
    await show(SidebarNav, books, groups);
    expect(artist("TAYA").getAttribute("aria-expanded")).toBe("false");
    expect(artist("Zed").getAttribute("aria-expanded")).toBe("false");
    expect(link("Test Song")).toBeNull();
  });
  it("AC2 an artist opens its songs, each linking to its page, and closes them again", async () => {
    await show(SidebarNav, books, groups);
    await userEvent.click(artist("TAYA"));
    expect(artist("TAYA").getAttribute("aria-expanded")).toBe("true");
    expect(link("Test Song")?.getAttribute("href")).toBe("/songs/AAAAAAAAAAA");
    expect(link("Other Song")?.getAttribute("href")).toBe("/songs/BBBBBBBBBBB");
    expect(link("Zed Song")).toBeNull();
    await userEvent.click(artist("TAYA"));
    expect(artist("TAYA").getAttribute("aria-expanded")).toBe("false");
    expect(link("Test Song")).toBeNull();
  });
  it("AC2 several artists may be open at once", async () => {
    await show(SidebarNav, books, groups);
    await userEvent.click(artist("TAYA"));
    await userEvent.click(artist("Zed"));
    expect(link("Test Song")).toBeTruthy();
    expect(link("Zed Song")).toBeTruthy();
  });
  it("AC6 on a song page its artist is open and marked, and the song is the current page", async () => {
    pathname = "/songs/AAAAAAAAAAA";
    await show(SidebarNav, books, groups);
    expect(artist("TAYA").getAttribute("aria-expanded")).toBe("true");
    expect(artist("TAYA").getAttribute("aria-current")).toBe("true");
    expect(link("Test Song")?.getAttribute("aria-current")).toBe("page");
    expect(link("Other Song")?.hasAttribute("aria-current")).toBe(false);
    expect(artist("Zed").getAttribute("aria-expanded")).toBe("false");
    expect(artist("Zed").hasAttribute("aria-current")).toBe(false);
  });
  it("AC6 opens the artist of the new song after navigating to another artist's song", async () => {
    pathname = "/songs/AAAAAAAAAAA";
    const view = await act(async () =>
      render(<SidebarNav books={Promise.resolve(books)} songs={Promise.resolve(groups)} />),
    );
    expect(artist("Zed").getAttribute("aria-expanded")).toBe("false");
    pathname = "/songs/ZZZZZZZZZZZ";
    await act(async () =>
      view.rerender(<SidebarNav books={Promise.resolve(books)} songs={Promise.resolve(groups)} />),
    );
    expect(artist("Zed").getAttribute("aria-expanded")).toBe("true");
    expect(artist("Zed").getAttribute("aria-current")).toBe("true");
    expect(link("Zed Song")?.getAttribute("aria-current")).toBe("page");
  });
  it("AC6 an artist the learner closed stays closed until the current song changes", async () => {
    pathname = "/songs/AAAAAAAAAAA";
    const view = await act(async () =>
      render(<SidebarNav books={Promise.resolve(books)} songs={Promise.resolve(groups)} />),
    );
    await userEvent.click(artist("TAYA"));
    expect(artist("TAYA").getAttribute("aria-expanded")).toBe("false");
    await act(async () =>
      view.rerender(<SidebarNav books={Promise.resolve(books)} songs={Promise.resolve(groups)} />),
    );
    expect(artist("TAYA").getAttribute("aria-expanded")).toBe("false");
    expect(link("Test Song")).toBeFalsy();
  });
  it("AC12 a closed artist's list is hidden from assistive technology", async () => {
    await show(SidebarNav, books, groups);
    const list = document.getElementById(artist("TAYA").getAttribute("aria-controls") ?? "");
    expect(list?.hidden).toBe(true);
    await userEvent.click(artist("TAYA"));
    expect(list?.hidden).toBe(false);
  });
  it("AC8 keeps the empty message and shows no artist entries", async () => {
    await show(SidebarNav, books, []);
    expect(screen.getByText("Todavía no hay canciones.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "TAYA" })).toBeNull();
  });
  it("AC9 shows the failure message while Biblia keeps working", async () => {
    await show(SidebarNav, books, null);
    expect(screen.getByText(/No se pudieron cargar las canciones/)).toBeTruthy();
    expect(link("Juan")?.getAttribute("href")).toBe("/bible/TEST/JHN");
    expect(link("Agregar canción")).toBeTruthy();
  });
  it("AC10 shows the fallback group as 'Otros artistas'", async () => {
    const fallback: ArtistSongs[] = [
      ...groups,
      { key: "", name: null, songs: [song("Lost Song", "LLLLLLLLLLL", "")] },
    ];
    await show(SidebarNav, books, fallback);
    expect(artist("Otros artistas")).toBeTruthy();
    await userEvent.click(artist("Otros artistas"));
    expect(link("Lost Song")?.getAttribute("href")).toBe("/songs/LLLLLLLLLLL");
  });
  it("AC12 each artist is a button that exposes and controls its list; songs are only tabbable when open", async () => {
    await show(SidebarNav, books, groups);
    const button = artist("TAYA");
    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("type")).toBe("button");
    const id = button.getAttribute("aria-controls");
    expect(id).toBeTruthy();
    const list = document.getElementById(id!)!;
    expect(list.tagName).toBe("UL");
    expect(within(list).queryAllByRole("link")).toHaveLength(0);
    button.focus();
    await userEvent.keyboard("{Enter}");
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(within(document.getElementById(id!)!).getAllByRole("link")).toHaveLength(2);
    await userEvent.keyboard(" ");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(within(document.getElementById(id!)!).queryAllByRole("link")).toHaveLength(0);
  });
  it("AC12 keeps DOM order equal to visual order: artist, its songs, next artist", async () => {
    await show(SidebarNav, books, groups);
    await userEvent.click(artist("TAYA"));
    await userEvent.click(artist("Zed"));
    const order = [
      artist("TAYA"),
      link("Other Song")!,
      link("Test Song")!,
      artist("Zed"),
      link("Zed Song")!,
    ];
    for (let i = 1; i < order.length; i++) {
      expect(
        order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });
});

describe("S-040 AC11 phone menu groups songs by artist", () => {
  const dialog = () => document.querySelector("dialog")!;
  const open = async (songs = groups) => {
    await show(MobileMenu, books, songs);
    await userEvent.click(screen.getByRole("button", { name: "Abrir menú" }));
  };
  it("AC11 lists artists first, opens the current song's artist, and marks the song", async () => {
    pathname = "/songs/ZZZZZZZZZZZ";
    await open();
    const d = within(dialog());
    expect(d.getByRole("button", { name: "TAYA" }).getAttribute("aria-expanded")).toBe("false");
    expect(d.getByRole("button", { name: "Zed" }).getAttribute("aria-expanded")).toBe("true");
    expect(d.getByRole("link", { name: "Zed Song" }).getAttribute("aria-current")).toBe("page");
    expect(d.queryByRole("link", { name: "Test Song" })).toBeNull();
  });
  it("AC11 toggling an artist keeps the dialog open; choosing a song closes it", async () => {
    await open();
    const d = within(dialog());
    await userEvent.click(d.getByRole("button", { name: "TAYA" }));
    expect(dialog().open).toBe(true);
    const song = d.getByRole("link", { name: "Test Song" });
    song.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(song);
    expect(dialog().open).toBe(false);
  });
});

describe("S-018 sidebar by role", () => {
  it("AC7 an admin sees the 'Agregar canción' link", async () => {
    await show(SidebarNav, books, [], admin);
    expect(link("Agregar canción")?.getAttribute("href")).toBe("/songs/new");
  });
  it("AC7 a user with role `user` does not see the link (sidebar and mobile menu)", async () => {
    await show(SidebarNav, books, groups, plainUser);
    expect(link("Agregar canción")).toBeNull();
    expect(document.querySelector('a[href="/songs/new"]')).toBeNull();
    cleanup();
    await show(MobileMenu, books, groups, plainUser);
    expect(document.querySelector('a[href="/songs/new"]')).toBeNull();
  });
  it.each([
    ["admin", admin],
    ["user", plainUser],
  ])(
    "AC3 AC14 a %s sees 'Cerrar sesión' as a form button (POST/action), never a link",
    async (_n, viewer) => {
      await show(SidebarNav, books, [], viewer);
      const button = screen.getByRole("button", { name: "Cerrar sesión" });
      expect(button.closest("form")).not.toBeNull();
      expect((button as HTMLButtonElement).type).toBe("submit");
      expect(screen.queryByRole("link", { name: "Cerrar sesión" })).toBeNull();
      expect(document.querySelector('a[href*="logout" i], a[href*="signout" i]')).toBeNull();
    },
  );
  it("AC3 the mobile menu also has 'Cerrar sesión'", async () => {
    await show(MobileMenu, books, [], plainUser);
    expect(
      screen.getAllByRole("button", { name: "Cerrar sesión", hidden: true }).length,
    ).toBeGreaterThan(0);
  });
});
