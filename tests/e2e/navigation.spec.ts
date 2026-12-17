import { expect, test } from "@playwright/test";

test("the sidebar leads to a chapter and stays clear of the player", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Principal" });
  await nav.getByRole("link", { name: "Juan", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Juan", level: 1 })).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Juan 1", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Juan 1", level: 1 })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Juan 1" })).toHaveAttribute("aria-current", "page");
  const side = (await nav.boundingBox())!;
  const player = (await page.getByRole("region", { name: "Controles de audio" }).boundingBox())!;
  expect(player.x).toBeGreaterThanOrEqual(side.x + side.width);
});

test("on a phone the menu opens, closes and navigates", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Principal" });
  const open = page.getByRole("button", { name: "Abrir menú" });
  await expect(nav).toBeHidden();
  await open.click();
  await expect(nav).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(nav).toBeHidden();
  await open.click();
  await page.mouse.click(350, 400);
  await expect(nav).toBeHidden();
  await open.click();
  await nav.getByRole("link", { name: "Repasar" }).click();
  await expect(page).toHaveURL(/\/review$/);
  await expect(nav).toBeHidden();
  await open.click();
  await page.goBack();
  await expect(page).not.toHaveURL(/review/);
  await expect(nav).toBeHidden();
  await page.goto("/read/TEST/JHN.1");
  await page.mouse.wheel(0, 2000);
  await expect(open).toBeInViewport();
});

test("an unknown book explains itself", async ({ page }) => {
  await page.goto("/bible/TEST/XXX");
  await expect(page.getByText(/Esa página no existe/)).toBeVisible();
});

test("the keyboard can skip the menu and see where it is", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Saltar al contenido" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const home = page.getByRole("link", { name: "Inicio" });
  await expect(home).toBeFocused();
  const [outline, background] = await home.evaluate((el) => [
    getComputedStyle(el).outlineColor,
    getComputedStyle(document.body).backgroundColor,
  ]);
  expect(outline).not.toBe(background);
  await skip.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
});
