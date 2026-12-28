// Runs after learn.spec.ts (alphabetical order, one worker), which leaves two verses in the deck.
import { expect, test, type Page } from "@playwright/test";
import { USER_STATE } from "./constants";

const shot = (page: Page, name: string) =>
  process.env.E2E_SHOTS
    ? page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png`, fullPage: true })
    : undefined;

test("S-010 the listening drill plays the saved verses one after another", async ({ page }) => {
  await page.goto("/listen");
  await expect(page.getByRole("heading", { name: "Escuchar sin calificar" })).toBeVisible();
  await expect(page.getByText("1 de 2")).toBeVisible();
  await shot(page, "listen");
  await page.getByRole("button", { name: "Empezar" }).click();
  await expect(page.getByText("2 de 2")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Escuchaste todas las frases.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: /Otra vez|Difícil|Bien|Fácil/ })).toHaveCount(0);
});

test("S-017 the progress page shows the deck and the streak", async ({ page }) => {
  await page.goto("/progress");
  await expect(page.getByRole("heading", { name: "Mi progreso" })).toBeVisible();
  await expect(page.getByText("Frases en tu mazo")).toBeVisible();
  await expect(page.getByText("1 día", { exact: true })).toBeVisible();
  await shot(page, "progress");
});

test("S-015 S-016 the admin corrects a verse and the reader shows it", async ({ page }) => {
  await page.goto("/read/TEST/JHN.1");
  await page.getByRole("link", { name: "Corregir" }).click();
  await expect(page.getByRole("heading", { name: "Corregir Juan 1" })).toBeVisible();
  await shot(page, "edit");
  const verse = page.getByRole("listitem").filter({ hasText: "Versículo 1" }).first();
  const spanish = verse.getByRole("textbox").first();
  const corrected = (await spanish.inputValue()).replace(/[,.]?$/, " hoy$&");
  await spanish.fill(corrected);
  await verse.getByRole("button", { name: "Guardar traducción" }).click();
  await expect(verse.getByText("Revisado")).toBeVisible();
  await verse.getByRole("button", { name: "Inicio: 0,1 s después" }).click();
  await verse.getByRole("button", { name: "Guardar tiempos" }).click();
  await expect(verse.getByRole("button", { name: "Guardar tiempos" })).toBeDisabled();
  await expect(verse.getByText("Inicio: 1,1 s")).toBeVisible();

  await page.getByRole("link", { name: "Volver" }).click();
  await expect(page.locator('[data-ref="JHN.1.1"]')).toContainText(corrected);
});

test("S-015 S-016 a basic user cannot open the corrections", async ({ browser }) => {
  const context = await browser.newContext({ storageState: USER_STATE });
  const page = await context.newPage();
  await page.goto("/read/TEST/JHN.1");
  await expect(page.locator('[data-ref="JHN.1.1"]')).toBeVisible();
  await expect(page.getByRole("link", { name: "Corregir" })).toHaveCount(0);
  await page.goto("/read/TEST/JHN.1/edit");
  await expect(page.getByText(/Esa página no existe/)).toBeVisible();
  await context.close();
});

test("the practice pages work on a phone without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ["/listen", "/progress", "/read/TEST/JHN.1/edit"]) {
    await page.goto(path);
    await expect(page.getByRole("heading").first()).toBeVisible();
    await shot(page, `phone-${path.split("/").at(-1)}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
  }
});
