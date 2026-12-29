// S-046: the paste-and-sync screen, with a fake YouTube player. INVENTED lyrics only.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadFlow, type CheckResult, type FlowProps, type SaveResult } from "../helpers/paste";

const navigate = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navigate, replace: navigate, refresh: vi.fn() }),
  usePathname: () => "/songs/new/paste",
}));

const ID = "abcDEF12_-x";
const URL_ = `https://www.youtube.com/watch?v=${ID}`;
const LINES = [
  "Lantern on the quiet shore",
  "Carry me where rivers run",
  "Lantern on the quiet shore",
];
const PASTED = `${LINES[0]}\n\n  ${LINES[1]}  \n${LINES[2]}\n`;
const ORIGINS = [
  "Sitio oficial del artista o la editorial",
  "Cuadernillo o partitura que tengo",
  "La transcribí de oído",
];
const HELP =
  "No copies la letra de sitios de letras ni de la descripción, los comentarios o los subtítulos de YouTube. Revisa que el sitio oficial permita copiarla.";
const MESSAGES = {
  youtubeUrl: "Pega un enlace de YouTube válido",
  title: "Escribe el título (máximo 200 caracteres)",
  artist: "Escribe el artista (máximo 200 caracteres)",
  lyrics: "Pega la letra: hasta 200 líneas, 200 caracteres por línea y 10000 en total",
  originKind: "Elige de dónde copiaste la letra",
  originDetail: "Escribe el detalle del origen (máximo 200 caracteres)",
  originUrl: "Escribe una dirección que empiece por http:// o https://",
};

type Events = {
  onReady: () => void;
  onStateChange: (e: { data: number }) => void;
  onError: (e: { data: number }) => void;
};
let events: Events;
let playerVars: Record<string, unknown>;
let videoId: string;
let frame: HTMLIFrameElement;
const player = {
  playVideo: vi.fn(),
  pauseVideo: vi.fn(),
  seekTo: vi.fn(),
  getCurrentTime: vi.fn(() => 0),
  getDuration: vi.fn(() => 60),
  destroy: vi.fn(),
};
const check = vi.fn<FlowProps["check"]>();
const save = vi.fn<FlowProps["save"]>();
const confirm = vi.fn(() => false);
const installPlayer = () =>
  Object.assign(window, {
    YT: {
      PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2 },
      Player: function (
        target: HTMLElement,
        options: { videoId: string; playerVars: Record<string, unknown>; events: Events },
      ) {
        events = options.events;
        playerVars = options.playerVars;
        videoId = options.videoId;
        // YouTube replaces the element with its iframe.
        frame = document.createElement("iframe");
        target.replaceWith(frame);
        setTimeout(() => options.events.onReady());
        return player;
      },
    },
  });

beforeEach(() => {
  vi.clearAllMocks();
  player.getCurrentTime.mockReturnValue(0);
  player.getDuration.mockReturnValue(60);
  check.mockResolvedValue({ ok: true, songId: ID });
  save.mockResolvedValue({ ok: true, songId: ID });
  vi.stubGlobal("confirm", confirm);
  vi.spyOn(window.history, "back").mockImplementation(() => {});
  installPlayer();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const wait = (ms = 0) => act(() => new Promise((r) => setTimeout(r, ms)));
const frames = () => wait(50);
const box = (name: RegExp) => screen.getByLabelText(name) as HTMLInputElement;
const type = (name: RegExp, value: string) => fireEvent.change(box(name), { target: { value } });
const press = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await wait();
};
const flowElement = async (props: Partial<FlowProps> = {}) => {
  const { PasteSongFlow } = await loadFlow();
  return <PasteSongFlow check={check} save={save} {...props} />;
};
const open = async (props: Partial<FlowProps> = {}) => {
  const view = render(await flowElement(props));
  await wait();
  return view;
};
function fill(origin = 1, lyrics = PASTED) {
  type(/Enlace de YouTube/, URL_);
  type(/^Título/, "Quiet Harbor Demo");
  type(/^Artista/, "Nobody Band");
  type(/Letra en inglés/, lyrics);
  fireEvent.click(screen.getByRole("radio", { name: ORIGINS[origin] }));
  if (origin !== 2) type(/Detalle del origen/, "Invented album booklet");
  if (origin === 0) type(/Dirección web/, "https://band.example.test/harbor");
}
/** The details filled in and accepted: the sync screen with a ready player. */
const toSync = async (lyrics = PASTED) => {
  const view = await open();
  fill(1, lyrics);
  await press("Continuar");
  await wait();
  return view;
};

const rows = () => [...document.querySelectorAll<HTMLElement>("li[data-line]")];
const states = () => rows().map((li) => li.dataset.state);
const tapButton = () => screen.getByRole("button", { name: /^Marcar línea/ }) as HTMLButtonElement;
const saveButton = () => screen.getByRole("button", { name: "Guardar" }) as HTMLButtonElement;
const tapAt = async (seconds: number) => {
  player.getCurrentTime.mockReturnValue(seconds);
  fireEvent.click(tapButton());
  await wait();
};
const tapAll = async (times = [5, 9.5, 14]) => {
  for (const t of times) await tapAt(t);
};
const key = async (init: KeyboardEventInit, target: Element = document.body) => {
  fireEvent.keyDown(target, init);
  await wait();
};
const saved = async () => {
  await press("Guardar");
  expect(save).toHaveBeenCalledTimes(1);
  return save.mock.calls[0][0];
};
const playing = async (data = 1) => {
  act(() => events.onStateChange({ data }));
  await wait();
};
const current = () => rows().findIndex((li) => li.getAttribute("aria-current") === "true");
const playAt = async (seconds: number) => {
  player.getCurrentTime.mockReturnValue(seconds);
  await frames();
};
const unloadAsks = () => {
  const event = new Event("beforeunload", { cancelable: true });
  act(() => void window.dispatchEvent(event));
  return event.defaultPrevented;
};

describe("S-046 AC1 AC7 the details step", () => {
  it("AC7 P1 P2 offers exactly three origins, with the warning and no 'Otro'", async () => {
    await open();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    for (const name of ORIGINS) expect(screen.getByRole("radio", { name })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: /Otro/ })).toBeNull();
    expect(screen.getByText(HELP)).toBeTruthy();
    expect(screen.getByText(/Una línea cantada por fila/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Guardar" })).toBeNull();
  });
  it.each([
    [
      0,
      {
        kind: "officialSite",
        detail: "Invented album booklet",
        url: "https://band.example.test/harbor",
      },
    ],
    [1, { kind: "booklet", detail: "Invented album booklet" }],
    [2, { kind: "byEar" }],
  ])("AC1 sends the typed values with origin %i", async (index, origin) => {
    await open();
    fill(index);
    await press("Continuar");
    expect(check).toHaveBeenCalledTimes(1);
    expect(check.mock.calls[0][0]).toEqual({
      youtubeUrl: URL_,
      title: "Quiet Harbor Demo",
      artist: "Nobody Band",
      lyrics: PASTED,
      origin,
    });
  });
  it("AC1 the link can come prefilled", async () => {
    await open({ initialYoutubeUrl: URL_ });
    expect(box(/Enlace de YouTube/).value).toBe(URL_);
  });
  it("AC7 marks each problem field, keeps what was typed and stays on the step", async () => {
    check.mockResolvedValue({
      ok: false,
      code: "invalidInput",
      fields: Object.keys(MESSAGES) as (keyof typeof MESSAGES)[],
    });
    await open();
    fill(0);
    await press("Continuar");
    for (const message of Object.values(MESSAGES)) expect(screen.getByText(message)).toBeTruthy();
    for (const name of [
      /Enlace de YouTube/,
      /^Título/,
      /^Artista/,
      /Letra en inglés/,
      /Detalle del origen/,
      /Dirección web/,
    ])
      expect(box(name).getAttribute("aria-invalid")).toBe("true");
    expect(box(/^Título/).value).toBe("Quiet Harbor Demo");
    expect(box(/Letra en inglés/).value).toBe(PASTED);
    expect(rows()).toHaveLength(0);
    expect(save).not.toHaveBeenCalled();
  });
  it.each<[string, CheckResult, string]>([
    [
      "published",
      {
        ok: false,
        code: "duplicate",
        progress: { step: "published", songId: ID, href: `/songs/${ID}` },
      },
      `/songs/${ID}`,
    ],
    [
      "waiting",
      {
        ok: false,
        code: "duplicate",
        progress: { step: "waiting", songId: ID, translatorConfigured: true },
      },
      `/songs/new/${ID}`,
    ],
  ])("AC8 a %s duplicate shows its link and does not open the video", async (_n, result, href) => {
    check.mockResolvedValue(result);
    await open();
    fill();
    await press("Continuar");
    expect(screen.getByText("Esta canción ya estaba agregada")).toBeTruthy();
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toContain(href);
    expect(rows()).toHaveLength(0);
    expect(frame?.isConnected ?? false).toBe(false);
  });
});

describe("S-046 AC2 the pasted text is the text", () => {
  it("AC2 lists every non-blank row in order, repeats included", async () => {
    await toSync();
    expect(rows()).toHaveLength(3);
    rows().forEach((li, i) => expect(within(li).getByText(LINES[i])).toBeTruthy());
    expect(videoId).toBe(ID);
  });
  it("AC2 'Editar letra' goes back with the values, and the times before the first change stay", async () => {
    await toSync();
    await tapAt(5);
    await tapAt(9.5);
    await press("Editar letra");
    expect(box(/Letra en inglés/).value).toBe(PASTED);
    type(/Letra en inglés/, `${LINES[0]}\nOther invented words\n${LINES[2]}`);
    await press("Continuar");
    await wait();
    expect(within(rows()[1]).getByText("Other invented words")).toBeTruthy();
    expect(states()).toEqual(["timed", "next", "pending"]);
  });
  it("AC2 another video clears every time", async () => {
    await toSync();
    await tapAt(5);
    await press("Editar letra");
    type(/Enlace de YouTube/, "https://youtu.be/zzzZZZ99_-y");
    await press("Continuar");
    await wait();
    expect(states()).toEqual(["next", "pending", "pending"]);
  });
});

describe("S-046 review: what was checked is what is saved", () => {
  it("AC1 AC2 the fields cannot change while 'Continuar' waits for its answer", async () => {
    let answer!: (result: CheckResult) => void;
    check.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await open();
    fill();
    await press("Continuar");
    for (const name of [/Enlace de YouTube/, /^Título/, /Letra en inglés/, /Detalle del origen/])
      expect(box(name).matches(":disabled")).toBe(true);
    await act(async () => answer({ ok: false, code: "serverError" }));
    expect(box(/Letra en inglés/).matches(":disabled")).toBe(false);
    expect(box(/Letra en inglés/).value).toBe(PASTED);
  });
  it("AC2 AC6 saving after 'Editar letra' without playing sends the known duration", async () => {
    await toSync();
    await tapAll();
    await press("Editar letra");
    player.getDuration.mockReturnValue(0); // a new player, before YouTube has the video's data
    type(/^Título/, "Quiet Harbor");
    await press("Continuar");
    await wait();
    expect(await saved()).toMatchObject({ durationMs: 60_000, startsMs: [5000, 9500, 14_000] });
  });
  it("AC3 a tap before the video has loaded says to play it first", async () => {
    await toSync();
    player.getDuration.mockReturnValue(0);
    await tapAt(0);
    expect(states()[0]).toBe("next");
    expect(screen.getByText("Reproduce el video antes de marcar.")).toBeTruthy();
    player.getDuration.mockReturnValue(60);
    await tapAt(5);
    expect(states()[0]).toBe("timed");
    expect(screen.queryByText("Reproduce el video antes de marcar.")).toBeNull();
  });
  it("AC3 holding Enter on the tap button is one tap", async () => {
    await toSync();
    expect(fireEvent.keyDown(tapButton(), { key: "Enter" })).toBe(true);
    // Prevented: the browser does not turn the repeated key into another click.
    expect(fireEvent.keyDown(tapButton(), { key: "Enter", repeat: true })).toBe(false);
  });
});

describe("S-046 AC3 tapping", () => {
  it("AC3 the button times the next line and shows the following one", async () => {
    await toSync();
    expect(states()).toEqual(["next", "pending", "pending"]);
    await tapAt(5);
    expect(states()).toEqual(["timed", "next", "pending"]);
    await tapAt(9.5);
    expect(states()).toEqual(["timed", "timed", "next"]);
  });
  it("AC3 the T key taps; a held key and other keys do not", async () => {
    await toSync();
    player.getCurrentTime.mockReturnValue(5);
    await key({ key: "t" });
    player.getCurrentTime.mockReturnValue(9.5);
    await key({ key: "t", repeat: true });
    await key({ key: "r" });
    expect(states()).toEqual(["timed", "next", "pending"]);
    await key({ key: "T" });
    expect(states()).toEqual(["timed", "timed", "next"]);
  });
  it("AC3 Space plays and pauses, and does not tap", async () => {
    await toSync();
    await key({ key: " " });
    expect(player.playVideo).toHaveBeenCalledTimes(1);
    await playing();
    await key({ key: " " });
    expect(player.pauseVideo).toHaveBeenCalledTimes(1);
    expect(states()).toEqual(["next", "pending", "pending"]);
  });
  it("AC3 pausing and resuming keeps the taps", async () => {
    await toSync();
    await playing();
    await tapAt(5);
    await playing(2);
    await playing(1);
    expect(states()).toEqual(["timed", "next", "pending"]);
    expect(frame.isConnected).toBe(true);
  });
  it("AC3 after pressing play inside the video the focus comes back, so T works", async () => {
    await toSync();
    frame.focus();
    expect(document.activeElement).toBe(frame);
    await playing();
    const section = screen.getByRole("region", { name: "Sincronizar la letra" });
    expect(document.activeElement).not.toBe(frame);
    expect(section.contains(document.activeElement)).toBe(true);
    player.getCurrentTime.mockReturnValue(5);
    await key({ key: "t" }, document.activeElement!);
    expect(states()[0]).toBe("timed");
    expect(screen.getByText(/Con el video seleccionado, las teclas son de YouTube/)).toBeTruthy();
  });
});

describe("S-046 AC4 correcting a tap", () => {
  it("AC4 undo clears the last time and goes back 3 seconds before it", async () => {
    await toSync();
    await tapAt(5);
    await tapAt(9.5);
    await press("Deshacer último toque");
    expect(states()).toEqual(["timed", "next", "pending"]);
    expect(player.seekTo).toHaveBeenLastCalledWith(6.5, true);
  });
  it("AC4 redo from a line clears it and the later ones, keeping the earlier times", async () => {
    await toSync();
    await tapAll();
    await press("Repetir desde la línea 2");
    expect(states()).toEqual(["timed", "next", "pending"]);
    expect(player.seekTo).toHaveBeenLastCalledWith(6.5, true);
    await tapAt(10);
    await tapAt(15);
    expect((await saved()).startsMs).toEqual([5000, 10_000, 15_000]);
  });
  it("AC4 the video never goes back before the start", async () => {
    await toSync();
    await tapAt(1);
    await press("Deshacer último toque");
    expect(player.seekTo).toHaveBeenLastCalledWith(0, true);
  });
});

describe("S-046 AC5 preview before saving", () => {
  it("AC5 plays from the start and highlights each line until the next one", async () => {
    await toSync();
    await tapAll();
    await press("Escuchar desde el inicio");
    expect(player.seekTo).toHaveBeenLastCalledWith(0, true);
    expect(player.playVideo).toHaveBeenCalled();
    await playing();
    await playAt(2);
    expect(current()).toBe(-1);
    await playAt(7);
    expect(current()).toBe(0);
    await playAt(12);
    expect(current()).toBe(1);
    await playAt(15);
    expect(current()).toBe(2);
    await press("Repetir desde la línea 3");
    expect(states()).toEqual(["timed", "timed", "next"]);
    expect(check).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
  });
});

describe("S-046 AC1 AC6 saving", () => {
  it("AC1 sends the pasted text and the times, then opens the progress page", async () => {
    await toSync();
    await tapAll();
    expect(await saved()).toEqual({
      youtubeUrl: URL_,
      title: "Quiet Harbor Demo",
      artist: "Nobody Band",
      lyrics: PASTED,
      origin: { kind: "booklet", detail: "Invented album booklet" },
      startsMs: [5000, 9500, 14_000],
      durationMs: 60_000,
    });
    expect(navigate).toHaveBeenCalledWith(`/songs/new/${ID}`);
    expect(confirm).not.toHaveBeenCalled();
  });
  it.each([
    [[] as number[], "Faltan 3 líneas por marcar"],
    [[5, 9.5], "Falta 1 línea por marcar"],
  ])("AC6 with taps %j says how many are missing and keeps them", async (times, message) => {
    await toSync();
    await tapAll(times);
    await press("Guardar");
    expect(screen.getByRole("alert").textContent).toContain(message);
    expect(save).not.toHaveBeenCalled();
    expect(states().filter((s) => s === "timed")).toHaveLength(times.length);
  });
  it("AC6 a video that ends before the last tap cannot be saved", async () => {
    await toSync();
    await tapAt(5);
    await tapAt(9.5);
    await playing(0);
    await tapAt(60);
    await press("Guardar");
    expect(screen.getByRole("alert").textContent).toContain("Falta 1 línea por marcar");
    expect(save).not.toHaveBeenCalled();
    expect(states()).toEqual(["timed", "timed", "next"]);
  });
  it.each<[string, SaveResult, RegExp]>([
    ["the session ended", { ok: false, code: "unauthenticated" }, /Tu sesión terminó/],
    ["the server failed", { ok: false, code: "serverError" }, /No se pudo/],
    [
      "YouTube refuses the video",
      { ok: false, code: "videoUnavailable" },
      /video no está disponible/i,
    ],
    [
      "the video was just added",
      { ok: false, code: "duplicate", progress: { step: "fetching", songId: ID } },
      /Esta canción ya estaba agregada/,
    ],
  ])("AC6 AC8 AC10 when %s it says so and keeps the taps", async (_n, result, message) => {
    save.mockResolvedValue(result);
    await toSync();
    await tapAll();
    await press("Guardar");
    expect(document.body.textContent).toMatch(message);
    expect(states()).toEqual(["timed", "timed", "timed"]);
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe("S-046 AC10 the video cannot be played", () => {
  it("AC10 says so in Spanish and saving is not possible", async () => {
    await toSync();
    act(() => events.onError({ data: 150 }));
    expect(screen.getByRole("alert").textContent).toMatch(/no está disponible en YouTube/);
    expect(saveButton().disabled).toBe(true);
    expect(tapButton().disabled).toBe(true);
    fireEvent.click(saveButton());
    expect(save).not.toHaveBeenCalled();
  });
  it("AC10 says so when YouTube's script does not load", async () => {
    delete window.YT;
    vi.spyOn(document.head, "append").mockImplementation((...nodes) => {
      const script = nodes[0] as HTMLScriptElement;
      setTimeout(() => script.onerror?.(new Event("error")));
    });
    await toSync();
    await wait(10);
    expect(screen.getByRole("alert").textContent).toMatch(
      /No se pudo cargar el reproductor de YouTube/,
    );
    expect(saveButton().disabled).toBe(true);
  });
});

describe("S-046 the video (licensing P8-P10)", () => {
  it("P8 P9 the player is at least 200 px and the controls are outside it", async () => {
    await toSync();
    const host = document.querySelector<HTMLElement>("[data-video]")!;
    expect(host.className).toContain("min-h-[200px]");
    expect(host.contains(tapButton())).toBe(false);
    expect(host.contains(saveButton())).toBe(false);
  });
  it("P9 AC3 a click or touch on the player is not a tap", async () => {
    await toSync();
    player.getCurrentTime.mockReturnValue(5);
    const host = document.querySelector<HTMLElement>("[data-video]")!;
    for (const element of [host, frame]) {
      fireEvent.pointerDown(element);
      fireEvent.click(element);
      fireEvent.touchEnd(element);
    }
    await wait();
    expect(states()).toEqual(["next", "pending", "pending"]);
  });
  it("P10 does not start on its own", async () => {
    await toSync();
    expect(playerVars.autoplay ?? 0).toBe(0);
    expect(player.playVideo).not.toHaveBeenCalled();
  });
  it("P10 pauses when the tab is hidden", async () => {
    await toSync();
    await playing();
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(player.pauseVideo).toHaveBeenCalled();
  });
  it("P10 pauses when the player leaves the view", async () => {
    let seen: (entries: { isIntersecting: boolean }[]) => void = () => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: typeof seen) {
          seen = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    await toSync();
    await playing();
    act(() => seen([{ isIntersecting: false }]));
    expect(player.pauseVideo).toHaveBeenCalled();
  });
});

describe("S-046 AC12 leaving midway", () => {
  it("AC12 warns once something is typed, not before", async () => {
    await open();
    expect(unloadAsks()).toBe(false);
    type(/Letra en inglés/, LINES[0]);
    expect(unloadAsks()).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });
  it("AC12 P8 with taps it pauses the video before warning", async () => {
    await toSync();
    await playing();
    await tapAt(5);
    expect(unloadAsks()).toBe(true);
    expect(player.pauseVideo).toHaveBeenCalled();
  });
  it("AC12 no warning after saving, and the lyrics are gone from the screen", async () => {
    await toSync();
    await tapAll();
    await saved();
    await wait();
    expect(unloadAsks()).toBe(false);
    expect(document.body.textContent).not.toContain(LINES[0]);
    for (const area of document.querySelectorAll("textarea")) expect(area.value).toBe("");
  });
  it("AC12 a page hidden by Next.js comes back empty", async () => {
    const flow = await flowElement();
    const view = render(<Activity mode="visible">{flow}</Activity>);
    await wait();
    fill();
    view.rerender(<Activity mode="hidden">{flow}</Activity>);
    await wait();
    view.rerender(<Activity mode="visible">{flow}</Activity>);
    await wait();
    expect(box(/Letra en inglés/).value).toBe("");
    expect(box(/^Título/).value).toBe("");
  });
});
