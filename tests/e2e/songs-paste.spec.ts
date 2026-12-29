// S-046 T9: a song is added by pasting its lyrics and tapping the lines, in a real browser. YouTube
// is faked in the browser (`fake-youtube.ts`) and on the server (`fake-network.mjs`). INVENTED
// lyrics only. SHOTS_DIR (optional) keeps screenshots outside the repository.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { LYRICS, SPANISH } from "../helpers/songs-api";
import {
  MONGO_URI_FILE,
  NETWORK_LOG,
  NO_SESSION,
  USER_STATE,
  VIDEO_UNAVAILABLE,
  type NetworkEntry,
} from "./constants";
import { fakeYouTube } from "./fake-youtube";

const ORIGIN_URL = "https://band.example.test/songs/harbor";
/** The first line is sung again at the end; blank rows and stray spaces on purpose. */
const SUNG = [LYRICS[0], LYRICS[1], LYRICS[2], LYRICS[0]];
const PASTED = `${SUNG[0]}\n\n  ${SUNG[1]}  \n${SUNG[2]}\n\n${SUNG[3]}\n`;
const watch = (id: string) => `https://www.youtube.com/watch?v=${id}`;

test.beforeEach(async ({ context }) => fakeYouTube(context));

// ---- helpers --------------------------------------------------------------------------------

const rows = (page: Page) => page.locator("li[data-line]");
const states = (page: Page) =>
  rows(page).evaluateAll((all) => all.map((li) => (li as HTMLElement).dataset.state));
const tapButton = (page: Page) => page.getByRole("button", { name: /^Marcar línea/ });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** Next.js keeps left pages in the document, hidden: only what is on screen counts. */
const field = (page: Page, name: RegExp) => page.getByLabel(name).filter({ visible: true });
const lyricsBox = (page: Page) => field(page, /Letra en inglés/);
const seek = (page: Page, seconds: number) => page.evaluate((s) => window.__yt.seek(s), seconds);
const isPlaying = (page: Page) => page.evaluate(() => window.__yt.playing());
const lastSeek = (page: Page) => page.evaluate(() => window.__yt.seeks.at(-1)!);

async function fillDetails(page: Page, videoId: string, lyrics = PASTED) {
  await field(page, /Enlace de YouTube/).fill(watch(videoId));
  await field(page, /^Título/).fill("Quiet Harbor Demo");
  await field(page, /^Artista/).fill("Nobody Band");
  await lyricsBox(page).fill(lyrics);
  await page.getByRole("radio", { name: "Sitio oficial del artista o la editorial" }).check();
  await field(page, /Detalle del origen/).fill("Invented Band official site");
  await field(page, /Dirección web/).fill(ORIGIN_URL);
}
/** Arrives by the links of the app, so Back has somewhere to go. */
async function openPaste(page: Page) {
  await page.goto("/songs/new");
  await page.getByRole("link", { name: "Pegar la letra" }).click();
  await expect(page).toHaveURL(/\/songs\/new\/paste$/);
}
async function toSync(page: Page, videoId: string, lyrics = PASTED) {
  await openPaste(page);
  await fillDetails(page, videoId, lyrics);
  await button(page, "Continuar").click();
  await expect(tapButton(page)).toBeEnabled();
}
async function tapAt(page: Page, seconds: number, how: "button" | "key" = "button") {
  const before = (await states(page)).filter((s) => s === "timed").length;
  await seek(page, seconds);
  if (how === "button") await tapButton(page).click();
  else await page.keyboard.press("t");
  await expect(rows(page).nth(before)).toHaveAttribute("data-state", "timed");
}
const tapAll = async (page: Page) => {
  for (const [i, t] of [5, 9.5, 14, 18].entries()) await tapAt(page, t, i % 2 ? "key" : "button");
};
function publish(videoId: string) {
  execFileSync(
    process.execPath,
    [
      join("node_modules", "tsx", "dist", "cli.mjs"),
      "--conditions=react-server",
      "tests/e2e/publish-waiting.ts",
      videoId,
    ],
    {
      env: {
        ...process.env,
        MONGODB_URI: readFileSync(MONGO_URI_FILE, "utf8"),
        MONGODB_DB: "e2e",
      },
    },
  );
}
const network = (): NetworkEntry[] =>
  readFileSync(NETWORK_LOG, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as NetworkEntry);
/** Every dialog the page opens, answered by `accept` (leave) or dismissed (stay). */
function dialogs(page: Page) {
  const seen: string[] = [];
  const answer = { accept: false };
  page.on("dialog", (dialog) => {
    seen.push(dialog.type());
    void (answer.accept ? dialog.accept() : dialog.dismiss());
  });
  return { seen, answer };
}
const settle = (page: Page) => page.waitForTimeout(600);

// ---- the whole way --------------------------------------------------------------------------

/** The save request of the first test, replayed as other people in the AC11 test. */
let saveRequest: { url: string; headers: Record<string, string>; body: string };

test("AC1-AC6 paste, tap, correct, preview, save, publish and study", async ({ page }) => {
  const actions: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.headers()["next-action"]) actions.push(r.url());
  });
  await toSync(page, "PPPPPPPPPPP");
  await expect(rows(page)).toHaveCount(4);
  for (const [i, line] of SUNG.entries()) await expect(rows(page).nth(i)).toContainText(line);
  expect(await page.evaluate(() => window.__yt.playVars.autoplay ?? 0)).toBe(0);
  expect(await isPlaying(page)).toBe(false);

  await button(page, "Reproducir").click();
  await tapAt(page, 5);
  await tapAt(page, 9.5, "key");

  // AC6: refused with the count, taps kept.
  await button(page, "Guardar").click();
  await expect(page.getByRole("alert").filter({ hasText: "líneas" })).toHaveText(
    "Faltan 2 líneas por marcar",
  );
  expect(await states(page)).toEqual(["timed", "timed", "next", "pending"]);

  await tapAt(page, 14);
  await tapAt(page, 30, "key");
  // AC4: undo the wrong tap, then redo from line 2.
  await button(page, "Deshacer último toque").click();
  expect(await states(page)).toEqual(["timed", "timed", "timed", "next"]);
  expect(await lastSeek(page)).toBeGreaterThanOrEqual(27);
  expect(await lastSeek(page)).toBeLessThan(28);
  await button(page, "Repetir desde la línea 2").click();
  expect(await states(page)).toEqual(["timed", "next", "pending", "pending"]);
  expect(await lastSeek(page)).toBeGreaterThanOrEqual(6.5);
  expect(await lastSeek(page)).toBeLessThan(7.5);
  await tapAt(page, 10, "key");
  await tapAt(page, 15);
  await tapAt(page, 20);
  await expect(tapButton(page)).toBeDisabled();

  // AC5: the preview highlights each line; nothing but "Continuar" reached the server.
  await button(page, "Escuchar desde el inicio").click();
  expect(await lastSeek(page)).toBe(0);
  await expect(page.locator('li[aria-current="true"]')).toHaveCount(0);
  for (const [i, t] of [6, 11, 16, 21].entries()) {
    await seek(page, t);
    await expect(rows(page).nth(i)).toHaveAttribute("aria-current", "true");
  }
  expect(actions).toHaveLength(1);

  const saving = page.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]);
  await button(page, "Guardar").click();
  const request = await saving;
  saveRequest = {
    url: request.url(),
    headers: await request.allHeaders(),
    body: request.postData()!,
  };
  await expect(page).toHaveURL(/\/songs\/new\/PPPPPPPPPPP$/);
  await expect(page.getByRole("status")).toContainText("Esperando la traducción");

  publish("PPPPPPPPPPP");
  await page.reload();
  await expect(page.getByRole("status")).toContainText("Lista");
  await page.getByRole("link", { name: "Abrir canción" }).click();
  await expect(page.getByRole("heading", { name: "Quiet Harbor Demo", level: 1 })).toBeVisible();
  await expect(
    page.getByText(
      "Letra copiada de: Invented Band official site. Sincronizada a mano en esta app, no por YouTube. Letra © sus autores y editores; uso personal de estudio.",
    ),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Invented Band official site" })).toHaveAttribute(
    "href",
    ORIGIN_URL,
  );
  await expect(page.locator("body")).not.toContainText("LRCLIB (");
  for (const line of SUNG) await expect(page.getByText(SPANISH.get(line)!).first()).toBeVisible();
  await button(page, "Reproducir").click();
  for (const [i, t] of [6, 11, 16, 21].entries()) {
    await seek(page, t);
    await expect(rows(page).nth(i)).toHaveAttribute("data-line", String(i));
    await expect(rows(page).nth(i)).toHaveAttribute("aria-current", "true");
  }
  await button(page, "Agregar al mazo la línea 2").click();
  await expect(page.getByText("Línea 2 agregada a tu mazo.")).toBeVisible();

  // AC8: the same video again is stopped at "Continuar".
  await openPaste(page);
  await fillDetails(page, "PPPPPPPPPPP");
  await button(page, "Continuar").click();
  await expect(page.getByText("Esta canción ya estaba agregada")).toBeVisible();
  await expect(page.getByRole("link", { name: "Abrir canción" })).toHaveAttribute(
    "href",
    "/songs/PPPPPPPPPPP",
  );
  await expect(rows(page)).toHaveCount(0);
});

test("AC11 a `user` and a visitor get no form, and their save request is refused", async ({
  browser,
}) => {
  for (const [state, code] of [
    [USER_STATE, "forbidden"],
    [NO_SESSION, "unauthenticated"],
  ] as const) {
    const context = await browser.newContext({ storageState: state });
    const page = await context.newPage();
    await page.goto("/songs/new/paste");
    if (code === "forbidden") {
      await expect(page.getByText(/no está disponible en este equipo/)).toBeVisible();
    } else await expect(page).toHaveURL(/\/login/);
    await expect(page.locator("textarea")).toHaveCount(0);

    const before = network().filter((e) => e.host.endsWith("youtube.com")).length;
    // The admin's cookie stays out: each context sends its own, or none.
    const headers = Object.fromEntries(
      Object.entries(saveRequest.headers).filter(
        ([name]) => !name.startsWith(":") && name !== "cookie",
      ),
    );
    const answer = await context.request.post(saveRequest.url, {
      headers,
      data: saveRequest.body.replaceAll("PPPPPPPPPPP", "SSSSSSSSSSS"),
    });
    const text = await answer.text();
    expect(text).toContain(`"code":"${code}"`);
    for (const line of LYRICS) expect(text).not.toContain(line);
    expect(network().filter((e) => e.host.endsWith("youtube.com")).length).toBe(before);
    await context.close();
  }
});

test("AC6 AC8 AC10 a refused save keeps the taps", async ({ page, context }) => {
  const kept = async () => expect(await states(page)).toEqual(Array(4).fill("timed"));
  // YouTube refuses the video when the server asks.
  await toSync(page, VIDEO_UNAVAILABLE);
  await tapAll(page);
  await button(page, "Guardar").click();
  await expect(page.getByText("El video no está disponible")).toBeVisible();
  await kept();

  // Another tab saves the same video first.
  const other = await context.newPage();
  await toSync(page, "QQQQQQQQQQQ");
  await toSync(other, "QQQQQQQQQQQ");
  await tapAll(other);
  await button(other, "Guardar").click();
  await expect(other).toHaveURL(/\/songs\/new\/QQQQQQQQQQQ$/);
  await other.close();
  await tapAll(page);
  await button(page, "Guardar").click();
  await expect(page.getByText("Esta canción ya estaba agregada")).toBeVisible();
  await kept();

  // The session ends while tapping.
  await toSync(page, "RRRRRRRRRRR");
  await tapAll(page);
  await context.clearCookies();
  await button(page, "Guardar").click();
  await expect(page.getByText(/Tu sesión terminó/)).toBeVisible();
  await expect(page).toHaveURL(/\/songs\/new\/paste$/);
  await kept();
});

test("AC10 a video that cannot be embedded, and a player script that does not load", async ({
  page,
}) => {
  await toSync(page, "TTTTTTTTTTT");
  await page.evaluate(() => window.__yt.fail(150));
  await expect(page.getByRole("alert").filter({ hasText: "video" })).toContainText(
    /no está disponible en YouTube|localhost/,
  );
  await expect(button(page, "Guardar")).toBeDisabled();
  await expect(tapButton(page)).toBeDisabled();

  await page.route("https://www.youtube.com/iframe_api", (route) => route.abort());
  await page.goto("/songs/new/paste");
  await fillDetails(page, "TTTTTTTTTTT");
  await button(page, "Continuar").click();
  await expect(page.getByText(/No se pudo cargar el reproductor de YouTube/)).toBeVisible();
  await expect(button(page, "Guardar")).toBeDisabled();
});

// ---- T and focus inside the player ----------------------------------------------------------

test("AC3 T taps after pressing play inside the video", async ({ page }) => {
  await toSync(page, "UUUUUUUUUUU");
  const inside = page
    .frameLocator("iframe[data-fake-player]")
    .getByRole("button", { name: "Play inside YouTube" });
  await inside.click();
  await expect.poll(() => isPlaying(page)).toBe(true);
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe("SECTION");
  await seek(page, 5);
  await page.keyboard.press("t");
  await expect(rows(page).nth(0)).toHaveAttribute("data-state", "timed");

  // Back inside the video the keys are YouTube's (the screen says so); the button still works.
  await inside.click();
  await seek(page, 9);
  await page.keyboard.press("t");
  await page.waitForTimeout(300);
  await expect(rows(page).nth(1)).toHaveAttribute("data-state", "next");
  await expect(
    page.getByText("Con el video seleccionado, las teclas son de YouTube."),
  ).toBeVisible();
  await tapButton(page).click();
  await expect(rows(page).nth(1)).toHaveAttribute("data-state", "timed");
});

// ---- leaving --------------------------------------------------------------------------------

/** A sync screen with one tap and the video playing. */
async function unsaved(page: Page, videoId: string) {
  await toSync(page, videoId);
  await button(page, "Reproducir").click();
  await tapAt(page, 5);
}
async function stillHere(page: Page) {
  await settle(page);
  await expect(page).toHaveURL(/\/songs\/new\/paste$/);
  expect(await states(page)).toEqual(["timed", "next", "pending", "pending"]);
}
/** Coming back by the links finds an empty form and no lyric anywhere on screen. */
async function comesBackEmpty(page: Page) {
  if (!/\/songs\/new$/.test(page.url()))
    await page
      .getByRole("navigation", { name: "Principal" })
      .getByRole("link", { name: "Agregar canción" })
      .click();
  await page.getByRole("link", { name: "Pegar la letra" }).click();
  await expect(lyricsBox(page)).toHaveValue("");
  await expect(field(page, /^Título/)).toHaveValue("");
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText(LYRICS[0])).toHaveCount(0);
}

test("AC12 a link and Cerrar sesión: staying and leaving", async ({ page }) => {
  await unsaved(page, "VVVVVVVVVVV");
  const dialog = dialogs(page);
  const nav = page.getByRole("navigation", { name: "Principal" });
  await nav.getByRole("link", { name: "Mi progreso" }).click();
  await stillHere(page);
  expect(dialog.seen).toEqual(["confirm"]);
  expect(await isPlaying(page)).toBe(false);

  await page.getByRole("button", { name: "Cerrar sesión" }).first().click();
  await stillHere(page);
  expect(dialog.seen).toEqual(["confirm", "confirm"]);

  dialog.answer.accept = true;
  await nav.getByRole("link", { name: "Mi progreso" }).click();
  await expect(page).toHaveURL(/\/progress$/);
  await settle(page);
  expect(dialog.seen).toHaveLength(3);
  await comesBackEmpty(page);
  expect(dialog.seen).toHaveLength(3);
});

test("AC12 reload and another site: one browser dialog, staying and leaving", async ({
  page,
  context,
}) => {
  await context.route("https://elsewhere.example.test/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>elsewhere</title>" }),
  );
  await unsaved(page, "WWWWWWWWWWW");
  const dialog = dialogs(page);
  await page.evaluate(() => void setTimeout(() => location.reload()));
  await expect.poll(() => dialog.seen.length).toBe(1);
  await stillHere(page);
  expect(dialog.seen).toEqual(["beforeunload"]);
  expect(await isPlaying(page)).toBe(false);

  dialog.answer.accept = true;
  await page.evaluate(() => void setTimeout(() => location.reload()));
  await expect(lyricsBox(page)).toHaveValue("");
  expect(dialog.seen).toEqual(["beforeunload", "beforeunload"]);

  await fillDetails(page, "WWWWWWWWWWW");
  await page.evaluate(
    () => void setTimeout(() => (location.href = "https://elsewhere.example.test/")),
  );
  await expect(page).toHaveURL("https://elsewhere.example.test/");
  expect(dialog.seen).toHaveLength(3);
});

test("AC12 Back: stay twice, then leave, with exactly one dialog each time", async ({ page }) => {
  await unsaved(page, "XXXXXXXXXXX");
  const dialog = dialogs(page);
  const back = () => page.evaluate(() => history.back());
  for (const count of [1, 2]) {
    await back();
    await expect.poll(() => dialog.seen.length).toBe(count);
    await stillHere(page);
    expect(dialog.seen).toEqual(Array(count).fill("confirm"));
  }
  dialog.answer.accept = true;
  await back();
  await expect(page).toHaveURL(/\/songs\/new$/);
  await settle(page);
  await expect(page).toHaveURL(/\/songs\/new$/);
  expect(dialog.seen).toEqual(["confirm", "confirm", "confirm"]);
  await expect(page.getByRole("heading", { name: "Agregar canción", level: 1 })).toBeVisible();
  await comesBackEmpty(page);
});

test("AC12 Back after a save, and after erasing the lyrics, goes back in one press", async ({
  page,
}) => {
  const dialog = dialogs(page);
  await openPaste(page);
  await lyricsBox(page).fill(LYRICS[0]);
  await lyricsBox(page).fill("");
  await page.evaluate(() => history.back());
  await expect(page).toHaveURL(/\/songs\/new$/);

  await toSync(page, "YYYYYYYYYYY");
  await tapAll(page);
  await button(page, "Guardar").click();
  await expect(page).toHaveURL(/\/songs\/new\/YYYYYYYYYYY$/);
  await page.evaluate(() => history.back());
  await expect(page).toHaveURL(/\/songs\/new$/);
  await settle(page);
  await expect(page).toHaveURL(/\/songs\/new$/);
  await expect(page.getByText(LYRICS[0])).toHaveCount(0);
  expect(dialog.seen).toEqual([]);
  await comesBackEmpty(page);
});

// ---- the player -----------------------------------------------------------------------------

test("P10 pauses when the tab is hidden or the player leaves the view", async ({ page }) => {
  await toSync(page, "ZZZZZZZZZZ1");
  await button(page, "Reproducir").click();
  expect(await isPlaying(page)).toBe(true);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(await isPlaying(page)).toBe(false);
  await page.evaluate(() => Reflect.deleteProperty(document, "hidden"));

  await button(page, "Reproducir").click();
  expect(await isPlaying(page)).toBe(true);
  // The player is sticky, so scrolling cannot remove it: move it off screen.
  await page.locator("[data-video]").evaluate((el) => {
    el.style.transform = "translateY(-3000px)";
  });
  await expect.poll(() => isPlaying(page)).toBe(false);
});

const LONG = [
  "Lantern on the quiet shore",
  "Carry me where rivers run",
  "Hold the morning in your hands",
  "Rest beside the open sea",
  "Paper boats along the bay",
  "Every window holds a light",
  "Walk me slowly to the pier",
  "Silver rain on wooden stairs",
  "Call my name across the field",
  "Home before the evening bell",
];

/** Player of at least 200x200, fully on screen, with nothing drawn over any part of it. */
async function playerIsClear(page: Page) {
  const report = await page.locator("iframe[data-fake-player]").evaluate((frame) => {
    const box = frame.getBoundingClientRect();
    const covered: string[] = [];
    for (const fx of [0.02, 0.25, 0.5, 0.75, 0.98])
      for (const fy of [0.02, 0.25, 0.5, 0.75, 0.98]) {
        const hit = document.elementFromPoint(box.x + box.width * fx, box.y + box.height * fy);
        if (hit !== frame) covered.push(`${fx},${fy}:${hit?.tagName}`);
      }
    return { width: box.width, height: box.height, top: box.top, covered };
  });
  expect(report.width).toBeGreaterThanOrEqual(200);
  expect(report.height).toBeGreaterThanOrEqual(200);
  expect(report.covered).toEqual([]);
}
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
/** True when the row is whole between the bottom of the sticky block and the bottom of the screen. */
const inSight = (page: Page, selector: string) =>
  page.evaluate((s) => {
    const line = document.querySelector(s)!.getBoundingClientRect();
    const block = document.querySelector("[data-video]")!.closest("section")!;
    const top = block.getBoundingClientRect().bottom;
    return {
      ok: line.top >= top - 1 && line.bottom <= window.innerHeight + 1,
      line: [Math.round(line.top), Math.round(line.bottom)],
      free: [Math.round(top), window.innerHeight],
    };
  }, selector);
async function shot(page: Page, name: string) {
  if (process.env.SHOTS_DIR)
    await page.screenshot({ path: join(process.env.SHOTS_DIR, `${name}.png`) });
}

test("P8 P9 at 320 px: a clear player, the button outside it, the lines in sight", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openPaste(page);
  await fillDetails(page, "ZZZZZZZZZZ2", LONG.join("\n"));
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await shot(page, "paste-details-320");
  await button(page, "Continuar").click();
  await expect(tapButton(page)).toBeEnabled();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await playerIsClear(page);
  const player = (await page.locator("[data-video]").boundingBox())!;
  const tapBox = (await tapButton(page).boundingBox())!;
  expect(tapBox.y).toBeGreaterThanOrEqual(player.y + player.height);
  await shot(page, "paste-sync-320-start");

  await button(page, "Reproducir").click();
  for (let i = 0; i < 6; i++) {
    await tapAt(page, 5 + i * 5);
    // The page follows the line just tapped; give the smooth scroll time to end.
    await page.waitForTimeout(900);
    await playerIsClear(page);
    expect
      .soft(await inSight(page, `li[data-line="${i}"]`), `line ${i + 1}, current`)
      .toMatchObject({ ok: true });
    expect.soft(await inSight(page, 'li[data-state="next"]'), `line ${i + 2}, next`).toMatchObject({
      ok: true,
    });
    if (i === 2) await shot(page, "paste-sync-320-tapping");
  }
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForTimeout(300);
  await playerIsClear(page);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test("P8 at 320 px: the first line to tap can be seen when the screen opens", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await toSync(page, "ZZZZZZZZZZ3", LONG.join("\n"));
  await page.waitForTimeout(900);
  const found = await inSight(page, 'li[data-state="next"]');
  await shot(page, "paste-sync-320-first-line");
  // The numbers are in the message: where the line is, and the space under the sticky block.
  expect(found, JSON.stringify(found)).toMatchObject({ ok: true });
});

test("P8 at 1280 px both steps fit and the player is clear", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openPaste(page);
  await fillDetails(page, "ZZZZZZZZZZ4", LONG.join("\n"));
  await shot(page, "paste-details-1280");
  await button(page, "Continuar").click();
  await expect(tapButton(page)).toBeEnabled();
  await button(page, "Reproducir").click();
  for (let i = 0; i < 4; i++) await tapAt(page, 5 + i * 5);
  await page.waitForTimeout(900);
  await playerIsClear(page);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await shot(page, "paste-sync-1280");
});

// Keep last: it reads everything the server's fetch fake saw.
test("AC1 P3 P6 the server asked YouTube only: never LRCLIB or the origin URL for these", async () => {
  const all = network();
  expect(all.filter((e) => e.url.includes("band.example.test"))).toEqual([]);
  expect(all.filter((e) => e.host.endsWith("googleapis.com"))).toEqual([]);
  expect(all.filter((e) => e.handled === "blocked" || e.handled === "dns-blocked")).toEqual([]);
});
