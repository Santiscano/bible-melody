// S-038 T1: the "Agregar canción" form (client component). Spanish copy and accessibility.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddSongForm } from "@/components/songs/AddSongForm";
import type { AddSongFormState } from "@/schemas/songs";
import { es } from "@/i18n/es";

afterEach(cleanup);

type Action = (previous: AddSongFormState, data: FormData) => Promise<AddSongFormState>;
const field = (name: RegExp) => screen.getByLabelText(name) as HTMLInputElement;
const youtube = () => field(/Enlace de YouTube/);
const lrclib = () => field(/ID de LRCLIB/);
const submit = () => screen.getByRole("button", { name: "Agregar canción" }) as HTMLButtonElement;

const VALID = "https://www.youtube.com/watch?v=abcDEF12_-x";
async function fillAndSend(user: ReturnType<typeof userEvent.setup>) {
  await user.type(youtube(), VALID);
  await user.type(lrclib(), "9001");
  await user.click(submit());
}
const invalid = (
  fields: ("youtubeUrl" | "lrclibId" | "title" | "artist" | "offsetMs")[],
  values: Record<string, string> = {},
): AddSongFormState => ({ ok: false, code: "invalidInput", fields, values });

describe("S-038 AC1 AC2 the form", () => {
  it("AC1 has labelled fields, the optional ones too, and sends the typed values", async () => {
    const action = vi.fn<Action>(async () => null);
    render(<AddSongForm action={action} />);
    expect(youtube().name).toBe("youtubeUrl");
    expect(lrclib().name).toBe("lrclib");
    expect(field(/Título \(opcional\)/).name).toBe("title");
    expect(field(/Artista \(opcional\)/).name).toBe("artist");
    expect(field(/Ajuste de la letra en milisegundos/).name).toBe("offsetMs");

    const user = userEvent.setup();
    await user.type(youtube(), VALID);
    await user.type(lrclib(), "https://lrclib.net/api/get/9001");
    await user.type(field(/Título/), "Mi título");
    await user.type(field(/Artista/), "Mi artista");
    await user.type(field(/Ajuste de la letra/), "-250");
    await user.click(submit());

    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    const data = action.mock.calls[0][1];
    const sent = Object.fromEntries(
      ["youtubeUrl", "lrclib", "title", "artist", "offsetMs"].map((k) => [k, data.get(k)]),
    );
    expect(sent).toEqual({
      youtubeUrl: VALID,
      lrclib: "https://lrclib.net/api/get/9001",
      title: "Mi título",
      artist: "Mi artista",
      offsetMs: "-250",
    });
  });
  it("AC1 shows 'Buscando la letra…' while the action runs, in place, then clears it", async () => {
    let finish!: (state: AddSongFormState) => void;
    const action = vi.fn<Action>(() => new Promise((resolve) => (finish = resolve)));
    render(<AddSongForm action={action} />);
    expect(screen.queryByText("Buscando la letra…")).toBeNull();
    await fillAndSend(userEvent.setup());

    expect(await screen.findByText("Buscando la letra…")).toBeTruthy();
    expect(youtube().value).toBe(VALID); // the page is still there: no reload
    expect(screen.getAllByRole("button").every((b) => (b as HTMLButtonElement).disabled)).toBe(
      true,
    ); // no double send
    finish(invalid(["lrclibId"], { youtubeUrl: VALID, lrclib: "0" }));
    await waitFor(() => expect(screen.queryByText("Buscando la letra…")).toBeNull());
  });
  it("AC2 leaving the optional fields empty is sent as is (no native validation blocks the form)", async () => {
    const action = vi.fn<Action>(async () => null);
    const { container } = render(<AddSongForm action={action} />);
    expect(container.querySelector("form")!.noValidate).toBe(true);
    expect(container.querySelector("input[type=url]")).toBeNull();
    expect(container.querySelector("[required]")).toBeNull();
    await fillAndSend(userEvent.setup());
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    const data = action.mock.calls[0][1];
    expect(data.get("title")).toBe("");
    expect(data.get("offsetMs")).toBe("");
  });
});

describe("S-038 AC4 field errors", () => {
  const messages = {
    youtubeUrl: "Pega un enlace de YouTube válido",
    lrclibId: "Escribe el número de LRCLIB (mayor que cero) o su enlace",
    title: "Máximo 200 caracteres",
    artist: "Máximo 200 caracteres",
    offsetMs: "Usa un número entero, como 1500 o -20000",
  } as const;
  const inputOf = {
    youtubeUrl: /Enlace de YouTube/,
    lrclibId: /ID de LRCLIB/,
    title: /Título/,
    artist: /Artista/,
    offsetMs: /Ajuste de la letra/,
  } as const;

  it.each(Object.keys(messages) as (keyof typeof messages)[])(
    "AC4 %s: the field is marked and described by its Spanish message",
    async (name) => {
      render(<AddSongForm action={async () => invalid([name])} />);
      await fillAndSend(userEvent.setup());
      const input = await screen.findByLabelText(inputOf[name]);
      await waitFor(() => expect(input.getAttribute("aria-invalid")).toBe("true"));
      const describedBy = input.getAttribute("aria-describedby");
      expect(describedBy).toBeTruthy();
      const text = describedBy!
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent ?? "")
        .join(" ");
      expect(text).toContain(messages[name]);
    },
  );
  it("AC4 only the fields with a problem are marked", async () => {
    render(<AddSongForm action={async () => invalid(["youtubeUrl"])} />);
    await fillAndSend(userEvent.setup());
    await waitFor(() => expect(youtube().getAttribute("aria-invalid")).toBe("true"));
    expect(lrclib().getAttribute("aria-invalid")).not.toBe("true");
    expect(screen.queryByText(messages.lrclibId)).toBeNull();
  });
  it("AC4 focus goes to the first field with a problem", async () => {
    render(<AddSongForm action={async () => invalid(["lrclibId", "offsetMs"])} />);
    await fillAndSend(userEvent.setup());
    await waitFor(() => expect(document.activeElement).toBe(lrclib()));
  });
  it("AC4 what the owner typed is kept (the form is not reset)", async () => {
    const values = {
      youtubeUrl: "https://example.com/x",
      lrclib: "0",
      title: "Mi título",
      artist: "Mi artista",
      offsetMs: "20 s",
    };
    render(
      <AddSongForm action={async () => invalid(["youtubeUrl", "lrclibId", "offsetMs"], values)} />,
    );
    await fillAndSend(userEvent.setup());
    await waitFor(() => expect(youtube().getAttribute("aria-invalid")).toBe("true"));
    expect(youtube().value).toBe(values.youtubeUrl);
    expect(lrclib().value).toBe(values.lrclib);
    expect(field(/Título/).value).toBe(values.title);
    expect(field(/Artista/).value).toBe(values.artist);
    expect(field(/Ajuste de la letra/).value).toBe(values.offsetMs);
  });
  it("AC4 the field messages never show a raw code", async () => {
    const { container } = render(<AddSongForm action={async () => invalid(["lrclibId"])} />);
    await fillAndSend(userEvent.setup());
    await screen.findByText(messages.lrclibId);
    for (const raw of ["invalidInput", "lrclibId", "undefined", "[object"])
      expect(container.textContent).not.toContain(raw);
  });
});

describe("S-038 AC5 AC10 other answers of the action", () => {
  it("AC5 a server error shows a plain Spanish message and keeps the form usable", async () => {
    render(<AddSongForm action={async () => ({ ok: false, code: "serverError" })} />);
    await fillAndSend(userEvent.setup());
    expect(await screen.findByText("No se pudo completar. Intenta de nuevo.")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("No se pudo completar");
    expect(submit().disabled).toBe(false);
    expect(document.body.textContent).not.toContain("serverError");
  });
  it.each(["unauthenticated", "forbidden"] as const)(
    "S-018 AC7 a '%s' answer says it is not available and shows no raw code",
    async (code) => {
      render(<AddSongForm action={async () => ({ ok: false, code })} />);
      await fillAndSend(userEvent.setup());
      expect((await screen.findByRole("alert")).textContent).toBe(es.songsAdd.unavailable);
      expect(document.body.textContent).not.toContain(code);
    },
  );
});
