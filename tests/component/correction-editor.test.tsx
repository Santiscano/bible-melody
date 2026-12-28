// S-015 S-016: the correction page.
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CorrectionEditor } from "@/components/edit/CorrectionEditor";
import type { CorrectionResult, EditItem, EditView } from "@/schemas/corrections";
import { chapter } from "../helpers/fixtures";
import { fakeMedia } from "../helpers/media";

const items: EditItem[] = chapter.verses.map((v, i) => ({
  key: v.ref,
  label: String(v.n),
  textEn: v.textEn,
  textEs: v.textEs,
  phrasePairs: v.phrasePairs,
  reviewed: i === 0,
  startMs: v.startMs,
  endMs: v.endMs,
}));
const view: EditView = {
  id: chapter._id,
  title: "Juan 1",
  audio: { url: chapter.audio.url, durationMs: 9000 },
  items,
};
const save = vi.fn<(input: unknown) => Promise<CorrectionResult>>();
let media: ReturnType<typeof fakeMedia>;
beforeEach(() => {
  media = fakeMedia();
  save.mockReset();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const open = (over: Partial<EditView> = {}) =>
  render(
    <CorrectionEditor
      view={{ ...view, ...over }}
      backHref="/read/TEST/JHN.1"
      saveTranslation={save}
      saveTiming={save}
    />,
  );
const row = (n: number) => within(screen.getByText(`Versículo ${n}`).closest("li") as HTMLElement);
const press = (n: number, name: string) => userEvent.click(row(n).getByRole("button", { name }));

describe("S-015 times", () => {
  it("AC1 AC2 nudges, plays the draft and saves it", async () => {
    save.mockResolvedValue({
      ok: true,
      items: items.map((v, i) => (i === 1 ? { ...v, startMs: 3300 } : v)),
    });
    open();
    await press(2, "Inicio: 0,1 s antes");
    await press(2, "Inicio: 0,1 s antes");
    await press(2, "Escuchar");
    await vi.waitFor(() => expect(media.play).toHaveBeenCalled());
    expect(media.nowMs()).toBe(3300);
    await press(2, "Guardar tiempos");
    expect(save).toHaveBeenCalledWith({
      chapterId: chapter._id,
      verseRef: "JHN.1.2",
      startMs: 3300,
      endMs: 5500,
      shown: { startMs: 3500, endMs: 5500 },
    });
    expect(await row(2).findByText("Guardado.")).toBeTruthy();
    expect(row(2).getByText("Inicio: 3,3 s")).toBeTruthy();
  });
  it("AC4 says why times are refused and keeps the draft", async () => {
    save.mockResolvedValue({ ok: false, code: "bad_times" });
    open();
    await press(1, "Fin: 0,1 s después");
    await press(1, "Guardar tiempos");
    expect(await row(1).findByText(/Esos tiempos no sirven/)).toBeTruthy();
    expect(row(1).getByText("Fin: 3,1 s")).toBeTruthy();
  });
});

describe("S-016 Spanish", () => {
  it("AC1 counts reviewed items and can show only the pending ones", async () => {
    open();
    expect(screen.getByText("Revisados: 1 de 3")).toBeTruthy();
    await userEvent.click(screen.getByLabelText("Mostrar solo los pendientes"));
    expect(screen.queryByText("Versículo 1")).toBeNull();
    expect(screen.getByText("Versículo 2")).toBeTruthy();
  });
  it("AC2 approves without changes, and a failed connection is reported", async () => {
    save.mockRejectedValueOnce(new Error("offline"));
    open();
    await press(2, "Está bien");
    expect(await row(2).findByText(/Revisa la conexión/)).toBeTruthy();
    expect(save).toHaveBeenCalledWith({
      id: chapter._id,
      key: "JHN.1.2",
      textEn: items[1].textEn,
      spanish: items[1].phrasePairs.map((p) => p.es),
      shown: items[1].phrasePairs.map((p) => p.es),
    });
  });
  it("AC3 sends the Spanish that was on the page, and says when it was out of date", async () => {
    save.mockResolvedValue({ ok: false, code: "stale" });
    open();
    const field = row(1).getByLabelText("The small boat");
    await userEvent.clear(field);
    await userEvent.type(field, "La barca pequeña");
    await press(1, "Guardar traducción");
    expect(await row(1).findByText(/ya cambió en otra ventana/)).toBeTruthy();
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        spanish: ["La barca pequeña", "salió temprano."],
        shown: ["El barco pequeño", "salió temprano."],
      }),
    );
  });
  it("AC4 explains a broken rule and keeps what was typed", async () => {
    save.mockResolvedValue({ ok: false, code: "broken_rules", problems: ["glossary"] });
    open();
    const field = row(1).getByLabelText("The small boat");
    await userEvent.clear(field);
    await userEvent.type(field, "La barca");
    await press(1, "Guardar traducción");
    expect(await row(1).findByText(/acordada en el glosario/)).toBeTruthy();
    expect((field as HTMLTextAreaElement).value).toBe("La barca");
  });
  it("a song has lines, no times and no player", () => {
    open({ audio: undefined });
    expect(screen.getByText("Línea 1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Guardar tiempos" })).toBeNull();
    expect(document.querySelector("audio")).toBeNull();
  });
});
