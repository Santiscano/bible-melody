// S-024 AC3, opt-in: needs the network and the real openbible.com recording.
// Run with: E2E_LIVE=1 playwright test --grep @live  (tests/e2e/server.ts then publishes
// a John 3 fixture chapter whose audio is not in AUDIO_DIR).
import { expect, test, type Page } from "@playwright/test";
import { es } from "../../src/i18n/es";

test.skip(!process.env.E2E_LIVE, "set E2E_LIVE=1 to run against openbible.com");
test.setTimeout(90_000);

const time = (page: Page) => page.evaluate(() => document.querySelector("audio")!.currentTime);
const paused = (page: Page) => page.evaluate(() => document.querySelector("audio")!.paused);

test("AC3 @live plays, seeks and repeats a verse through the redirect", async ({ page }) => {
  await page.goto("/read/TEST/JHN.3");
  await page.getByRole("radio", { name: "1×", exact: true }).check({ force: true });

  await page.getByRole("button", { name: "Reproducir" }).click();
  await expect.poll(() => time(page), { timeout: 30_000 }).toBeGreaterThan(0.5);
  await expect(page.getByRole("alert").filter({ hasText: es.player.audioError })).toHaveCount(0);

  // Choosing verse 2 seeks to its start (fixture startMs 3500) and keeps playing.
  await page.getByRole("button", { name: "Escuchar versículo 2" }).click();
  await expect.poll(() => time(page), { timeout: 30_000 }).toBeGreaterThanOrEqual(3.4);
  expect(await time(page)).toBeLessThan(6);
  expect(await paused(page)).toBe(false);
  await expect(page.locator('[data-ref="JHN.1.2"]')).toHaveAttribute("aria-current", "true");

  // With repeat on, the audio stays inside verse 2 (fixture 3.5 s to 5.5 s) for longer than one pass.
  await page.getByRole("button", { name: "Repetir versículo" }).click();
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(1000);
    const t = await time(page);
    expect(t).toBeGreaterThanOrEqual(3.3);
    expect(t).toBeLessThan(5.8);
  }
  await expect(page.getByRole("alert").filter({ hasText: es.player.audioError })).toHaveCount(0);
});
