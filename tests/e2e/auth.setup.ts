// S-018 setup project: signs in THROUGH THE REAL LOGIN SCREEN as the seeded admin and the seeded basic
// user (see `server.ts`) and saves each browser state. The default project reuses the admin state, so
// every pre-existing spec runs signed in; `auth.spec.ts` picks its own state per test.
import { expect, test as setup, type Page } from "@playwright/test";
import {
  ADMIN_EMAIL,
  ADMIN_STATE,
  E2E_PASSWORD,
  NO_SESSION,
  USER_EMAIL,
  USER_STATE,
} from "./constants";

setup.use({ storageState: NO_SESSION });

export async function signInThroughUi(page: Page, email: string, password = E2E_PASSWORD) {
  await page.goto("/login");
  await page.getByLabel(/correo/i).fill(email);
  await page.getByLabel(/contraseña/i).fill(password);
  await page.getByRole("button", { name: /entrar|iniciar sesión|ingresar/i }).click();
}

for (const [name, email, path] of [
  ["admin", ADMIN_EMAIL, ADMIN_STATE],
  ["user", USER_EMAIL, USER_STATE],
] as const) {
  setup(`sign in as the seeded ${name}`, async ({ page }) => {
    await signInThroughUi(page, email);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("button", { name: "Cerrar sesión" }).first()).toBeAttached();
    await page.context().storageState({ path });
  });
}
