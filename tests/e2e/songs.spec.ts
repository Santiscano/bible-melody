import { expect, test } from "@playwright/test";

// A stand-in for YouTube's script: the tests never reach YouTube. Time runs while "playing".
const fakeYouTube = `
window.YT = {
  PlayerState: { ENDED: 0, PLAYING: 1, PAUSED: 2 },
  Player: function (el, o) {
    var box = document.createElement("div");
    box.setAttribute("data-fake-player", o.videoId);
    box.style.cssText = "width:100%;height:100%;background:#000";
    el.replaceWith(box);
    var t = 0, from = 0, playing = false;
    var now = function () { return playing ? (performance.now() - from) / 1000 : t; };
    this.getCurrentTime = now;
    this.playVideo = function () { from = performance.now() - t * 1000; playing = true; o.events.onStateChange({ data: 1 }); };
    this.pauseVideo = function () { t = now(); playing = false; o.events.onStateChange({ data: 2 }); };
    this.seekTo = function (s) { t = s; from = performance.now() - s * 1000; };
    this.destroy = function () { box.remove(); };
    setTimeout(function () { o.events.onReady(); });
  },
};
window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady();
`;

test.beforeEach(async ({ page }) => {
  await page.route("https://www.youtube.com/iframe_api", (route) =>
    route.fulfill({ contentType: "text/javascript", body: fakeYouTube }),
  );
});

test("a learner opens a song and the lyrics follow the video", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Principal" });
  await nav.getByRole("button", { name: "Test Artist" }).click();
  await nav.getByRole("link", { name: "Test Song" }).click();
  await expect(page.getByRole("heading", { name: "Test Song", level: 1 })).toBeVisible();
  await expect(page.getByText("Camina conmigo otra vez")).toBeVisible();

  await page.getByRole("button", { name: "Reproducir" }).click();
  const line = (n: number) => page.locator(`[data-line="${n}"]`);
  await expect(line(0)).toHaveAttribute("aria-current", "true");
  await expect(line(1)).toHaveAttribute("aria-current", "true");

  await page.getByRole("button", { name: "Escuchar línea 3" }).click();
  await expect(line(2)).toHaveAttribute("aria-current", "true");

  await page.getByRole("button", { name: "Adelantar la letra" }).click();
  await expect(page.getByText("+0,25 s")).toBeVisible();
  await page.reload();
  await expect(page.getByText("+0,25 s")).toBeVisible();
  await page.getByRole("button", { name: "Retrasar la letra" }).click();
  await expect(page.getByText("0,00 s")).toBeVisible();

  const later = page.getByRole("button", { name: "Retrasar 5 segundos la letra" });
  for (const value of ["−5,00 s", "−10,00 s", "−15,00 s", "−20,00 s"]) {
    const saved = page.waitForResponse((r) => r.request().method() === "POST");
    await later.click();
    await saved;
    await expect(page.getByText(value)).toBeVisible();
  }
  await page.reload();
  await expect(page.getByText("−20,00 s")).toBeVisible();
  const earlier = page.getByRole("button", { name: "Adelantar 5 segundos la letra" });
  for (const value of ["−15,00 s", "−10,00 s", "−5,00 s", "0,00 s"]) {
    await earlier.click();
    await expect(page.getByText(value, { exact: true })).toBeVisible();
  }
});

test("on a phone the video stays at least 200 by 200 pixels", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/songs/AAAAAAAAAAA");
  await expect(page.getByText("Canta una canción tranquila esta noche")).toBeVisible();
  const box = (await page.locator("[data-fake-player]").boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(200);
  expect(box.height).toBeGreaterThanOrEqual(200);
  await page.mouse.wheel(0, 1500);
  await expect(page.locator("[data-fake-player]")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  // The line being sung scrolls into view just under the sticky video, never behind it.
  await page.getByRole("button", { name: "Escuchar línea 3" }).click();
  const current = page.locator('[data-line="2"]');
  await expect(current).toHaveAttribute("aria-current", "true");
  await expect(current).toBeInViewport();
  await expect(async () => {
    const player = (await page.getByRole("region", { name: "Video y controles" }).boundingBox())!;
    const line = (await current.boundingBox())!;
    expect(line.y).toBeGreaterThanOrEqual(player.y + player.height - 1);
  }).toPass();
});

test("an unknown song explains itself", async ({ page }) => {
  await page.goto("/songs/BBBBBBBBBBB");
  await expect(page.getByText(/Esa página no existe/)).toBeVisible();
});

// S-034 AC9: songs added through the API stay invisible until they are published.
test("AC9 a song waiting for its translation is not listed and has no page", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Principal" });
  await nav.getByRole("button", { name: "Test Artist" }).click();
  await expect(nav.getByRole("link", { name: "Test Song" })).toBeVisible();
  await expect(nav.getByRole("button", { name: "Hidden Artist" })).toHaveCount(0);
  await expect(page.getByText("Pending Hidden Song")).toHaveCount(0);
  await expect(page.getByText("Failed Hidden Song")).toHaveCount(0);
  for (const id of ["CCCCCCCCCCC", "DDDDDDDDDDD"]) {
    await page.goto(`/songs/${id}`);
    await expect(page.getByText(/Esa página no existe/)).toBeVisible();
  }
});

// S-040 AC2 AC6
test("AC2 AC6 the sidebar lists artists, opens one, and keeps the current song's artist open", async ({
  page,
}) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Principal" });
  const artist = nav.getByRole("button", { name: "Test Artist" });
  await expect(artist).toHaveAttribute("aria-expanded", "false");
  await expect(nav.getByRole("link", { name: "Test Song" })).toHaveCount(0);

  await artist.click();
  await expect(artist).toHaveAttribute("aria-expanded", "true");
  await artist.click();
  await expect(artist).toHaveAttribute("aria-expanded", "false");
  await artist.click();

  await nav.getByRole("link", { name: "Test Song" }).click();
  await expect(page.getByRole("heading", { name: "Test Song", level: 1 })).toBeVisible();
  await page.reload();
  await expect(artist).toHaveAttribute("aria-expanded", "true");
  await expect(artist).toHaveAttribute("aria-current", "true");
  await expect(nav.getByRole("link", { name: "Test Song" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});
