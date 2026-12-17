import { expect, test } from "@playwright/test";

test("a learner listens, saves two verses and reviews them", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));

  await page.goto("/");
  await expect(page.getByText("No tienes repasos pendientes")).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: /Juan/ }).click();
  await page.getByRole("main").getByRole("link", { name: "Juan 1", exact: true }).click();

  // S-005: the highlight follows the audio
  await page.getByRole("radio", { name: "1×", exact: true }).check({ force: true });
  await page.getByRole("button", { name: "Reproducir" }).click();
  await expect(page.locator('[data-ref="JHN.1.1"]')).toHaveAttribute("aria-current", "true");
  await expect(page.locator('[data-ref="JHN.1.2"]')).toHaveAttribute("aria-current", "true");

  // S-005 AC3: repetition brings the audio back
  await page.getByRole("button", { name: "Escuchar versículo 1" }).click();
  await page.getByRole("button", { name: "Repetir versículo" }).click();
  await page.waitForTimeout(3500);
  await expect(page.locator('[data-ref="JHN.1.1"]')).toHaveAttribute("aria-current", "true");

  // After using the mouse, Space still plays and pauses
  await page.getByRole("button", { name: "Repetir versículo" }).click();
  const paused = () => page.evaluate(() => document.querySelector("audio")!.paused);
  expect(await paused()).toBe(false);
  await page.keyboard.press("Space");
  expect(await paused()).toBe(true);
  await page.getByText("0,9×").click();
  await page.keyboard.press("Space");
  expect(await paused()).toBe(false);
  await expect(page.getByRole("button", { name: "Repetir versículo" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );

  // S-006
  await page.getByRole("button", { name: "Español" }).click();
  await expect(page.getByText("salió temprano.")).toBeHidden();

  // S-007: saved, and still saved after reloading
  await page.getByRole("button", { name: "Agregar al mazo el versículo 1" }).click();
  await expect(page.locator('[data-ref="JHN.1.1"]').getByText("En tu mazo")).toBeVisible();
  await page.getByRole("button", { name: "Agregar al mazo el versículo 3" }).click();
  await expect(page.locator('[data-ref="JHN.1.3"]').getByText("En tu mazo")).toBeVisible();
  await page.reload();
  await expect(page.getByText("En tu mazo")).toHaveCount(2);

  // S-009
  await page.getByRole("link", { name: "Repasar" }).click();
  await expect(page.getByText("Quedan 2")).toBeVisible();
  await expect(page.getByRole("article").getByText("The small boat left early.")).toBeVisible();
  await page.waitForTimeout(500); // grades are ignored right after a card appears
  await page.getByRole("button", { name: /Fácil/ }).click();
  await expect(
    page.getByRole("article").getByText("His friends brought warm bread."),
  ).toBeVisible();
  await expect(page.getByText("Queda 1")).toBeVisible();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /Bien/ }).click();
  // "Bien" on a new card brings it back in the same session
  await expect(page.getByText("Queda 1")).toBeVisible();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /Bien/ }).click();
  await expect(page.getByRole("heading", { name: "¡Terminaste por hoy!" })).toBeVisible();
  await expect(page.getByText(/Próximo repaso: en \d+ días?\./)).toBeVisible();

  // Returning shows the updated state, not the old session
  await page.getByRole("link", { name: "Ir a los capítulos" }).click();
  await expect(page.getByText("No tienes repasos pendientes")).toBeVisible();
  expect(errors).toEqual([]);
});

test("an unknown chapter explains itself", async ({ page }) => {
  await page.goto("/read/TEST/XXX.9");
  await expect(page.getByText(/Esa página no existe/)).toBeVisible();
});

test("works on a phone without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ["/", "/bible/TEST/JHN", "/read/TEST/JHN.1", "/review"]) {
    await page.goto(path);
    await expect(page.getByRole("heading").first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
  }
});
