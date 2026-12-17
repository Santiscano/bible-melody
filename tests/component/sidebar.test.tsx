import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MobileMenu, SidebarNav } from "@/components/nav/Sidebar";
import { groupByBook } from "@/lib/library";
import { controlOwnsKey } from "@/lib/media";

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

const books = groupByBook([
  { versionId: "TEST", ref: "JHN.1", title: "Juan 1" },
  { versionId: "TEST", ref: "JHN.2", title: "Juan 2" },
  { versionId: "TEST", ref: "ACT.1", title: "Hechos 1" },
]);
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
  it("AC1 AC2 lists every section, one entry per book, and marks the current page", () => {
    render(<SidebarNav books={books} />);
    expect(link("Inicio")?.getAttribute("aria-current")).toBe("page");
    expect(link("Repasar")?.getAttribute("href")).toBe("/review");
    expect(link("Juan")?.getAttribute("href")).toBe("/bible/TEST/JHN");
    expect(link("Hechos")).toBeTruthy();
  });
  it("AC1 shows the chapters of the book being read, with the current one marked", () => {
    pathname = "/read/TEST/JHN.2";
    render(<SidebarNav books={books} />);
    expect(link("Juan 2")?.getAttribute("aria-current")).toBe("page");
    expect(link("Juan 1")?.hasAttribute("aria-current")).toBe(false);
    expect(link("Hechos 1")).toBeNull();
    expect(link("Inicio")?.hasAttribute("aria-current")).toBe(false);
  });
  it("AC2 opens and closes a submenu", async () => {
    render(<SidebarNav books={books} />);
    const bible = screen.getByRole("button", { name: "Biblia" });
    expect(bible.getAttribute("aria-expanded")).toBe("true");
    await userEvent.click(bible);
    expect(bible.getAttribute("aria-expanded")).toBe("false");
    expect(link("Juan")).toBeNull();
    await userEvent.click(bible);
    expect(link("Juan")).toBeTruthy();
  });
  it("AC4 says there are no songs yet", () => {
    render(<SidebarNav books={books} />);
    expect(screen.getByText("Todavía no hay canciones.")).toBeTruthy();
  });
});

describe("S-022 AC3 phone menu", () => {
  const dialog = () => document.querySelector("dialog")!;
  const open = async () => {
    const view = render(<MobileMenu books={books} />);
    expect(dialog().open).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Abrir menú" }));
    expect(dialog().open).toBe(true);
    return view;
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
