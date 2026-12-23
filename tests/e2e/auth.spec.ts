// S-018 e2e: login, the locked app, roles, cookie, logout. The server is `tests/e2e/server.ts`: a throwaway
// database with `admin@e2e.test` (admin) and `user@e2e.test` (user), both with the password in constants.ts.
// Failed sign-ins are kept few on purpose: 5 per email / 20 per address within 15 minutes lock the form.
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { chapter, song } from "../helpers/fixtures";
import {
  ADMIN_EMAIL,
  ADMIN_STATE,
  E2E_PASSWORD,
  NO_SESSION,
  USER_EMAIL,
  USER_STATE,
} from "./constants";

const signIn = async (page: Page, email: string, password = E2E_PASSWORD, next?: string) => {
  await page.goto(next === undefined ? "/login" : `/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel(/correo/i).fill(email);
  await page.getByLabel(/contraseña/i).fill(password);
  await page.getByRole("button", { name: /entrar|iniciar sesión|ingresar/i }).click();
};
const logoutButton = (page: Page) => page.getByRole("button", { name: "Cerrar sesión" }).first();

/** Anything a learner page would show: none of it may reach a visitor without a session. */
const LEARNER_TEXT = [
  ...chapter.verses.flatMap((v) => [v.textEn, v.textEs]),
  ...song.lines.flatMap((l) => [l.textEn, l.textEs]),
  song.title,
  chapter.title,
].filter(Boolean) as string[];
const expectNoLearnerContent = (text: string) => {
  for (const secret of LEARNER_TEXT) expect(text).not.toContain(secret);
};

// ---- every page URL, derived from the source tree so a new page is covered automatically --------
const PARAMS: Record<string, string> = {
  version: "TEST",
  book: "JHN",
  chapter: "JHN.1",
  id: "AAAAAAAAAAA",
};
function pageUrls(): string[] {
  const urls: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name === "page.tsx") {
        const segments = dir
          .replaceAll("\\", "/")
          .replace(/^src\/app\/\(app\)\/?/, "")
          .split("/")
          .filter(Boolean)
          .map((segment) => {
            const param = /^\[(\w+)\]$/.exec(segment)?.[1];
            if (!param) return segment;
            if (!(param in PARAMS)) throw new Error(`Add a fixture for the [${param}] param`);
            return PARAMS[param];
          });
        urls.push(`/${segments.join("/")}`);
      }
    }
  };
  const root = join("src", "app", "(app)");
  if (existsSync(root)) walk(root); // missing until the route group exists: the list test then fails
  return urls.sort();
}

test.describe("S-018 a visitor without a session", () => {
  test.use({ storageState: NO_SESSION });

  test("AC4 the page list is not empty and has the known pages", () => {
    const urls = pageUrls();
    expect(urls).toEqual(
      expect.arrayContaining([
        "/",
        "/review",
        "/songs/new",
        "/songs/AAAAAAAAAAA",
        "/bible/TEST/JHN",
        "/read/TEST/JHN.1",
      ]),
    );
  });

  for (const url of pageUrls()) {
    test(`AC4 ${url} goes to the login screen and leaks no learner content`, async ({
      page,
      request,
    }) => {
      const raw = await request.get(url, { maxRedirects: 0 });
      expect(raw.status()).toBe(307);
      expect(raw.headers()["location"]).toContain("/login");
      expectNoLearnerContent(await raw.text());

      await page.goto(url);
      await expect(page).toHaveURL(/\/login(\?|$)/);
      await expect(page.getByLabel(/correo/i)).toBeVisible();
      expectNoLearnerContent(await page.locator("body").innerText());
      expectNoLearnerContent(await page.content());
    });
  }

  test("AC4 the login screen is reachable, in Spanish, with no menu data", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByLabel(/correo/i)).toBeVisible();
    await expect(page.getByLabel(/contraseña/i)).toBeVisible();
    await expect(page.getByRole("link", { name: "Juan" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Repasar" })).toHaveCount(0);
    expectNoLearnerContent(await page.content());
  });

  test("AC5 AC6 the audio URL and the songs API answer 401 without a session", async ({
    request,
  }) => {
    const audio = await request.get("/api/audio/fixture.mp3", {
      maxRedirects: 0,
      headers: { Range: "bytes=0-9" },
    });
    expect(audio.status()).toBe(401);
    expect(audio.headers()["location"]).toBeUndefined();
    const remote = await request.get("/api/audio/BSB_43_Jhn_004_D.mp3", { maxRedirects: 0 });
    expect(remote.status()).toBe(401); // no redirect to openbible.com either
    const songs = await request.post("/api/songs", { data: {}, maxRedirects: 0 });
    expect(songs.status()).toBe(401);
  });

  test("AC3 signs in with email and password, lands on the home and sees 'Cerrar sesión'", async ({
    page,
  }) => {
    await signIn(page, ADMIN_EMAIL);
    await expect(page).toHaveURL(/\/$/);
    await expect(logoutButton(page)).toBeVisible();
  });

  test("AC3 works with the keyboard only", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel(/correo/i).focus();
    await page.keyboard.type(USER_EMAIL);
    await page.keyboard.press("Tab");
    await page.keyboard.type(E2E_PASSWORD);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/$/);
  });

  test("AC10 a wrong password and an unknown email show the same message", async ({ page }) => {
    await signIn(page, USER_EMAIL, "not-the-right-password");
    const wrong = page.locator('[role="alert"]:not(#__next-route-announcer__)');
    await expect(wrong).toContainText("Correo o contraseña incorrectos");
    const first = await wrong.innerText();
    await signIn(page, "nobody@e2e.test", "not-the-right-password");
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)')).toContainText(
      "Correo o contraseña incorrectos",
    );
    expect(await page.locator('[role="alert"]:not(#__next-route-announcer__)').innerText()).toBe(
      first,
    );
    await expect(page).toHaveURL(/\/login/);
  });

  test.describe("AC9 the return path", () => {
    test("AC9 a visitor sent from /songs/new comes back to it after signing in (admin)", async ({
      page,
    }) => {
      await page.goto("/songs/new");
      await expect(page).toHaveURL(/\/login\?next=%2Fsongs%2Fnew/);
      await page.getByLabel(/correo/i).fill(ADMIN_EMAIL);
      await page.getByLabel(/contraseña/i).fill(E2E_PASSWORD);
      await page.getByRole("button", { name: /entrar|iniciar sesión|ingresar/i }).click();
      await expect(page).toHaveURL(/\/songs\/new$/);
      await expect(page.getByLabel(/Enlace de YouTube/)).toBeVisible();
    });
    for (const next of ["https://evil.com", "//evil.com", "/\\evil.com", "%2F%2Fevil.com"]) {
      test(`AC9 next=${next} lands on this app's home, never on another origin`, async ({
        page,
        baseURL,
      }) => {
        await signIn(page, ADMIN_EMAIL, E2E_PASSWORD, next);
        await expect(logoutButton(page)).toBeVisible();
        expect(new URL(page.url()).origin).toBe(new URL(baseURL!).origin);
        expect(new URL(page.url()).pathname).toBe("/");
      });
    }
  });

  test("AC13 the cookie is httpOnly, SameSite=Lax, path /, expires in about 30 days, and hidden from scripts", async ({
    page,
    context,
  }) => {
    await signIn(page, ADMIN_EMAIL);
    await expect(logoutButton(page)).toBeVisible();
    const cookie = (await context.cookies()).find((c) => c.name === "bm_session");
    expect(cookie).toBeTruthy();
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/", secure: false });
    expect(cookie!.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const days = (cookie!.expires - Date.now() / 1000) / 86_400;
    expect(days).toBeGreaterThan(29);
    expect(days).toBeLessThan(31);
    expect(await page.evaluate(() => document.cookie)).not.toContain("bm_session");
  });

  test("AC14 'Cerrar sesión' ends the session; replaying the old cookie is refused everywhere", async ({
    page,
    context,
  }) => {
    await signIn(page, ADMIN_EMAIL);
    await expect(logoutButton(page)).toBeVisible();
    const old = await context.cookies();
    await logoutButton(page).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
    // the browser still had the old cookie value
    await context.addCookies(old);
    await page.goto("/review");
    await expect(page).toHaveURL(/\/login/);
    expect((await page.request.get("/api/audio/fixture.mp3", { maxRedirects: 0 })).status()).toBe(
      401,
    );
  });
});

test.describe("S-018 AC3 on a phone", () => {
  test.use({ storageState: NO_SESSION, viewport: { width: 390, height: 844 }, hasTouch: true });
  test("AC3 the login form fits the screen and signing in works", async ({ page }) => {
    await page.goto("/login");
    const form = page.getByRole("button", { name: /entrar|iniciar sesión|ingresar/i });
    await expect(form).toBeVisible();
    const box = (await form.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await signIn(page, USER_EMAIL);
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("S-018 AC7 only admins add songs", () => {
  test.describe("as the admin", () => {
    test.use({ storageState: ADMIN_STATE });
    test("AC7 sees the link and the form", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByRole("link", { name: "Agregar canción" }).first()).toBeVisible();
      await page.goto("/songs/new");
      await expect(page.getByLabel(/Enlace de YouTube/)).toBeVisible();
    });
    test("AC6 the audio route plays and seeks with the session cookie", async ({ request }) => {
      const res = await request.get("/api/audio/fixture.mp3", {
        maxRedirects: 0,
        headers: { Range: "bytes=0-9" },
      });
      expect(res.status()).toBe(206);
      expect(res.headers()["location"]).toBeUndefined();
    });
  });
  test.describe("as a basic user", () => {
    test.use({ storageState: USER_STATE });
    test("AC7 has no 'Agregar canción' link and /songs/new says it is not available", async ({
      page,
    }) => {
      await page.goto("/");
      await expect(logoutButton(page)).toBeVisible();
      await expect(page.getByRole("link", { name: "Agregar canción" })).toHaveCount(0);
      await page.goto("/songs/new");
      await expect(page.getByText("no está disponible")).toBeVisible();
      await expect(page.getByLabel(/Enlace de YouTube/)).toHaveCount(0);
      await page.goto("/songs/new/CCCCCCCCCCC");
      await expect(page.getByText("no está disponible")).toBeVisible();
    });
    test("AC7 can still study: the home, the review and the reader open", async ({ page }) => {
      for (const url of ["/", "/review", "/read/TEST/JHN.1"]) {
        await page.goto(url);
        await expect(page).toHaveURL(new RegExp(`${url.replace(/[.]/g, "\\.")}$`));
      }
    });
  });
});
