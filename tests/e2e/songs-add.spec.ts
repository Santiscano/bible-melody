// S-038 T1: a song is added from the browser and followed until the translation step.
// Runs signed in as the seeded admin (S-018) with no translator; `fake-network.mjs` answers
// YouTube and LRCLIB from fixtures (invented lyrics) and refuses everything else, so no request
// leaves the machine. Seeds: AAAAAAAAAAA published, CCCCCCCCCCC pending, DDDDDDDDDDD failed
// (lyricsNotFound, no stored request). Who may add songs (S-018 AC7) is covered here for the
// basic user in `auth.spec.ts` and by integration/component tests for every other case.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import {
  E2E_TOKEN,
  GUARDED_HOSTS,
  LRCLIB_MISSING,
  NETWORK_LOG,
  VIDEO_UNAVAILABLE,
  type NetworkEntry,
} from "./constants";

const watUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
const entries = (): NetworkEntry[] =>
  readFileSync(NETWORK_LOG, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as NetworkEntry)
    // Next's own requests to this e2e server (RSC fetches after a redirect) are not outside traffic.
    .filter((e) => e.host !== "127.0.0.1" && e.host !== "localhost");
const about = (id: string) => entries().filter((e) => e.url.includes(id));

const youtube = (page: Page) => page.getByLabel(/Enlace de YouTube/);
const lrclib = (page: Page) => page.getByLabel(/ID de LRCLIB/);
const send = (page: Page) => page.getByRole("button", { name: "Agregar canción" });
async function add(page: Page, id: string, lrclibId = "9001") {
  await page.goto("/songs/new");
  await youtube(page).fill(watUrl(id));
  await lrclib(page).fill(lrclibId);
  await send(page).click();
}

// AC9: everything the browser receives while a test runs is kept and searched afterwards.
const FORBIDDEN = [
  E2E_TOKEN,
  "GEMINI",
  "Lantern on the quiet shore",
  "Carry me where rivers run",
  "Hold the morning in your hands",
  "Rest beside the open sea",
  "Invented",
  "Pending Hidden Song",
  "Hidden Artist",
  "Failed Hidden Song",
];
let bodies: Promise<string>[] = [];
test.beforeEach(({ page }) => {
  bodies = [];
  page.on("response", (response) => {
    const type = response.request().resourceType();
    if (!["document", "script", "fetch", "xhr", "other"].includes(type)) return;
    bodies.push(response.text().catch(() => ""));
  });
});
test.afterEach(async ({ page }) => {
  const seen = [...(await Promise.all(bodies)), await page.content().catch(() => "")];
  for (const secret of FORBIDDEN)
    expect(
      seen.some((body) => body.includes(secret)),
      `${secret} reached the browser`,
    ).toBe(false);
});

test("AC1 AC3 a learner adds a song and follows it to the translation step without reloading", async ({
  page,
}) => {
  await page.goto("/songs/new");
  await expect(page.getByRole("heading", { name: "Agregar canción", level: 1 })).toBeVisible();
  await page.evaluate(() => ((window as unknown as { __kept: boolean }).__kept = true));
  await youtube(page).fill(watUrl("EEEEEEEEEEE"));
  await lrclib(page).fill("9001");
  await send(page).click();

  await expect(page).toHaveURL(/\/songs\/new\/EEEEEEEEEEE$/);
  // no lyric or Spanish text on this page, only the step
  await expect(page.getByRole("status")).toContainText("Esperando la traducción", {
    timeout: 30_000,
  });
  await expect(page.getByTestId("waiting-reason")).toContainText(/traductor autom/i);
  await expect(page.getByRole("link", { name: "Abrir canción" })).toHaveCount(0);
  // the same document all along: the form submit did not reload the page
  expect(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept)).toBe(true);
  // exactly one fetch of each source, from the fixtures
  const mine = about("EEEEEEEEEEE").concat(about("lrclib.net/api/get/9001"));
  expect(mine.filter((e) => e.host === "www.youtube.com")).toHaveLength(1);
  expect(entries().filter((e) => e.url === "https://lrclib.net/api/get/9001")).toHaveLength(1);
});

test("AC2 the optional title, artist and offset are accepted; leaving them empty is valid too", async ({
  page,
}) => {
  await page.goto("/songs/new");
  await youtube(page).fill(watUrl("FFFFFFFFFFF"));
  await lrclib(page).fill("https://lrclib.net/api/get/9001");
  await page.getByLabel(/Título/).fill("Mi título");
  await page.getByLabel(/Artista/).fill("Mi artista");
  await page.getByLabel(/Ajuste de la letra/).fill("-250");
  await send(page).click();
  await expect(page).toHaveURL(/\/songs\/new\/FFFFFFFFFFF$/);
  await expect(page.getByRole("status")).toContainText("Esperando la traducción", {
    timeout: 30_000,
  });
});

test("AC4 an invalid form marks each field with its message and sends nothing anywhere", async ({
  page,
}) => {
  await page.goto("/songs/new");
  const before = entries().length;
  await youtube(page).fill("https://example.com/watch?v=abcDEF12_-x");
  await lrclib(page).fill("0");
  await page.getByLabel(/Ajuste de la letra/).fill("20 s");
  await send(page).click();

  await expect(youtube(page)).toHaveAttribute("aria-invalid", "true");
  await expect(youtube(page)).toHaveAccessibleDescription(/Pega un enlace de YouTube válido/);
  await expect(lrclib(page)).toHaveAccessibleDescription(
    /Escribe el número de LRCLIB \(mayor que cero\) o su enlace/,
  );
  await expect(page.getByLabel(/Ajuste de la letra/)).toHaveAccessibleDescription(
    /Usa un número entero, como 1500 o -20000/,
  );
  await expect(youtube(page)).toBeFocused();
  await expect(youtube(page)).toHaveValue("https://example.com/watch?v=abcDEF12_-x");
  await expect(page).toHaveURL(/\/songs\/new$/);
  expect(entries().length).toBe(before); // no request to YouTube, LRCLIB or Gemini
});

test("AC5 a video that is not available says so in Spanish and 'Intentar de nuevo' asks again", async ({
  page,
}) => {
  await add(page, VIDEO_UNAVAILABLE);
  await expect(page.getByRole("status")).toContainText("El video no está disponible", {
    timeout: 30_000,
  });
  await expect(page.locator("body")).not.toContainText("videoUnavailable");
  const first = about(VIDEO_UNAVAILABLE).length;
  expect(first).toBe(1);

  await page.getByRole("button", { name: "Intentar de nuevo" }).click();
  await expect.poll(() => about(VIDEO_UNAVAILABLE).length, { timeout: 30_000 }).toBe(2);
  await expect(page.getByRole("status")).toContainText("El video no está disponible", {
    timeout: 30_000,
  });
});

test("AC5 lyrics that LRCLIB does not have: message, and 'Probar con otro ID' keeps the video", async ({
  page,
}) => {
  await add(page, "GGGGGGGGGGG", LRCLIB_MISSING);
  await expect(page.getByRole("status")).toContainText(
    "No encontramos la letra con ese ID de LRCLIB",
    { timeout: 30_000 },
  );
  await expect(page.getByRole("button", { name: "Intentar de nuevo" })).toHaveCount(0);
  await page.getByRole("link", { name: "Probar con otro ID" }).click();
  await expect(page).toHaveURL(/\/songs\/new\?v=GGGGGGGGGGG$/);
  await expect(youtube(page)).toHaveValue(new RegExp("GGGGGGGGGGG"));
});

test("AC5 a failed song that was added before shows its reason, without a raw code or title", async ({
  page,
}) => {
  await page.goto("/songs/new/DDDDDDDDDDD");
  await expect(page.getByRole("status")).toContainText(
    "No encontramos la letra con ese ID de LRCLIB",
  );
  await expect(page.locator("body")).not.toContainText("lyricsNotFound");
  await expect(page.getByRole("button", { name: "Intentar de nuevo" })).toHaveCount(0);
});

test("AC6 a song waiting for its translation says why, with no retry when there is no translator, and nothing loops", async ({
  page,
}) => {
  await page.goto("/songs/new/CCCCCCCCCCC");
  await expect(page.getByRole("status")).toContainText("Esperando la traducción");
  await expect(page.getByTestId("waiting-reason")).toContainText(/traductor autom/i);
  await expect(page.getByRole("button", { name: "Reintentar traducción" })).toHaveCount(0);
  const before = entries().length;
  await page.waitForTimeout(7_000); // longer than two polling periods
  expect(entries().length).toBe(before);
});

test("AC7 adding a published song again opens its state, not a second song", async ({ page }) => {
  const before = entries().length;
  await add(page, "AAAAAAAAAAA");
  await expect(page).toHaveURL(/\/songs\/new\/AAAAAAAAAAA\?existing=1$/);
  await expect(page.getByText("Esta canción ya estaba agregada")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Lista");
  await expect(page.getByRole("link", { name: "Abrir canción" })).toHaveAttribute(
    "href",
    "/songs/AAAAAAAAAAA",
  );
  expect(entries().length).toBe(before);
});

test("AC7 adding a song that is already waiting shows its waiting state", async ({ page }) => {
  const before = entries().length;
  await add(page, "CCCCCCCCCCC");
  await expect(page).toHaveURL(/\/songs\/new\/CCCCCCCCCCC\?existing=1$/);
  await expect(page.getByText("Esta canción ya estaba agregada")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Esperando la traducción");
  expect(entries().length).toBe(before);
});

test("AC8 reloading or coming back by the link keeps the state from the server", async ({
  page,
}) => {
  await add(page, "HHHHHHHHHHH");
  await expect(page).toHaveURL(/\/songs\/new\/HHHHHHHHHHH$/);
  await expect(page.getByRole("status")).toContainText("Esperando la traducción", {
    timeout: 30_000,
  });
  await page.reload();
  await expect(page.getByRole("status")).toContainText("Esperando la traducción");
  await page.goto("/songs/new/HHHHHHHHHHH");
  await expect(page.getByRole("status")).toContainText("Esperando la traducción");
});

test("AC8 an id that does not exist says so and leads to the form", async ({ page }) => {
  for (const id of ["ZZZZZZZZZZZ", "abc"]) {
    await page.goto(`/songs/new/${id}`);
    await expect(page.getByText("No encontramos esta canción")).toBeVisible();
    await expect(page.getByRole("link", { name: "Agregar una canción" })).toHaveAttribute(
      "href",
      "/songs/new",
    );
  }
});

test("a phone shows the form without horizontal scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/songs/new");
  await expect(youtube(page)).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("the sidebar leads to the form", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Principal" })
    .getByRole("link", { name: "Agregar canción" })
    .click();
  await expect(page).toHaveURL(/\/songs\/new$/);
});

// Keep last: it reads everything the server's fetch fake saw during the whole file.
test("AC9 no request left the app for YouTube, LRCLIB or Gemini", async () => {
  const all = entries();
  expect(all.some((e) => e.handled === "fixture")).toBe(true); // the fake really was in use
  const guarded = all.filter((e) =>
    GUARDED_HOSTS.some((h) => e.host === h || e.host.endsWith(`.${h}`)),
  );
  expect(guarded.filter((e) => e.handled !== "fixture")).toEqual([]);
  expect(all.filter((e) => e.host.endsWith("googleapis.com"))).toEqual([]);
});
