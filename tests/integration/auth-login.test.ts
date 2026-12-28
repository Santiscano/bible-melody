// S-018 AC3 AC9 AC10 AC11 AC12 AC13: the login Server Action (`loginAction`) against an in-memory
// MongoDB. Passwords here are INVENTED. `redirect()` and the cookie jar are stand-ins; the clock is fixed.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, getDb } from "@/server/db/client";
import { setupTestDb } from "../helpers/db";
import {
  COOKIE_NAME,
  PLACEHOLDER_HASH,
  SESSION_MS,
  jar,
  redirectOf,
  resetJar,
  seedUser,
  sha256,
} from "../helpers/auth";

vi.mock("next/headers", async () => (await import("../helpers/auth")).nextHeadersMock);
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (await import("../helpers/auth")).redirectMock,
}));
// Spy on the hash check without changing it (AC10: it must run for unknown emails too).
vi.mock("@/server/auth/password", async (original) => {
  const real = await original<typeof import("@/server/auth/password")>();
  return { ...real, verifyPassword: vi.fn(real.verifyPassword) };
});

setupTestDb();

const NOW = new Date("2026-12-22T12:00:00Z");
const PASSWORD = "an invented password 42";
const WRONG = "another wrong password 1";
const MINUTE = 60_000;
const actions = () => import("@/app/login/actions");
const passwordModule = () => import("@/server/auth/password");

let hash: string;
beforeAll(async () => {
  hash = await (await passwordModule()).hashPassword(PASSWORD);
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  resetJar();
  vi.mocked((await passwordModule()).verifyPassword).mockClear();
});
afterEach(() => vi.useRealTimers());

const form = (email: string, password: string, next?: string) => {
  const data = new FormData();
  data.set("email", email);
  data.set("password", password);
  if (next !== undefined) data.set("next", next);
  return data;
};
async function login(email: string, password: string, next?: string) {
  const { loginAction } = await actions();
  let result: unknown;
  const redirectTo = await redirectOf(async () => {
    result = await loginAction(null as never, form(email, password, next));
  });
  return { result, redirectTo };
}
const admin = () => seedUser("admin", { email: "admin@example.test", passwordHash: hash });
const count = async (name: string) => (await getDb()).collection(name).countDocuments();

describe("S-018 AC3 successful sign-in", () => {
  it("AC3 starts a session, sets the cookie and goes to the dashboard home", async () => {
    const user = await admin();
    const { result, redirectTo } = await login("admin@example.test", PASSWORD);
    expect(redirectTo).toBe("/");
    expect(result).toBeUndefined(); // success redirects: there is no ok:true result
    expect(await count("sessions")).toBe(1);
    expect((await (await getDb()).collection("sessions").findOne({}))?.userId).toEqual(user._id);
    expect(jar.sets.map((c) => c.name)).toEqual([COOKIE_NAME]);
  });
  it("AC3 signing in again from the same browser ends its previous session", async () => {
    await admin();
    await login("admin@example.test", PASSWORD);
    await login("admin@example.test", PASSWORD);
    expect(await count("sessions")).toBe(1);
  });
  it("AC3 AC9 goes to the validated return path", async () => {
    await admin();
    expect((await login("admin@example.test", PASSWORD, "/songs/new")).redirectTo).toBe(
      "/songs/new",
    );
  });
  it("AC3 the email is case-insensitive and trimmed", async () => {
    await admin();
    expect((await login("  ADMIN@Example.Test ", PASSWORD)).redirectTo).toBe("/");
  });
  it("AC3 a user with role `user` can sign in too", async () => {
    await seedUser("user", { email: "ana@example.test", passwordHash: hash });
    expect((await login("ana@example.test", PASSWORD)).redirectTo).toBe("/");
  });
});

describe("S-018 AC9 safe return path after login", () => {
  it.each([
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "%2F%2Fevil.com",
    "/%5Cevil.com",
    "javascript:alert(1)",
    "/login",
  ])("AC9 next=%j lands on the dashboard home, never on another origin", async (next) => {
    await admin();
    const { redirectTo } = await login("admin@example.test", PASSWORD, next);
    expect(redirectTo).toBe("/");
  });
  it("AC9 a missing next lands on the home", async () => {
    await admin();
    expect((await login("admin@example.test", PASSWORD)).redirectTo).toBe("/");
  });
});

describe("S-018 AC10 generic login error", () => {
  const generic = { ok: false, code: "invalidCredentials" };
  it("AC10 a wrong password and an unknown email give the identical result", async () => {
    await admin();
    const wrong = await login("admin@example.test", WRONG);
    const unknown = await login("nobody@example.test", WRONG);
    expect(wrong.result).toEqual(generic);
    expect(unknown.result).toEqual(generic);
    expect(JSON.stringify(wrong)).toBe(JSON.stringify(unknown));
    expect(wrong.redirectTo).toBeUndefined();
    expect(unknown.redirectTo).toBeUndefined();
  });
  it("AC10 neither failure sets a cookie or creates a session", async () => {
    await admin();
    await login("admin@example.test", WRONG);
    await login("nobody@example.test", WRONG);
    expect(jar.sets).toEqual([]);
    expect(await count("sessions")).toBe(0);
  });
  it("AC10 the hash check runs exactly once in both cases (timing does not reveal the email)", async () => {
    await admin();
    const { verifyPassword } = await passwordModule();
    await login("admin@example.test", WRONG);
    expect(vi.mocked(verifyPassword)).toHaveBeenCalledTimes(1);
    vi.mocked(verifyPassword).mockClear();
    await login("nobody@example.test", WRONG);
    expect(vi.mocked(verifyPassword)).toHaveBeenCalledTimes(1);
    const { DUMMY_HASH } = await passwordModule();
    expect(vi.mocked(verifyPassword).mock.calls[0][1]).toBe(DUMMY_HASH);
  });
  it.each([
    ["empty email", "", WRONG],
    ["not an email", "not-an-email", WRONG],
    ["empty password", "admin@example.test", ""],
    ["a 129-character password", "admin@example.test", "x".repeat(129)],
  ])("AC10 invalid input (%s) gets the same generic result", async (_n, email, password) => {
    await admin();
    expect((await login(email, password)).result).toEqual(generic);
  });
  it("AC10 the message never says which part was wrong", async () => {
    await admin();
    const text = JSON.stringify([
      (await login("admin@example.test", WRONG)).result,
      (await login("nobody@example.test", WRONG)).result,
    ]);
    expect(text).not.toMatch(/email|correo|password|contraseña|exist/i);
  });
});

describe("S-018 AC11 login rate limiting", () => {
  const GOOD = "the invented right password";
  beforeEach(async () => {
    // Fast stand-in for scrypt: only `GOOD` against the placeholder hash is correct.
    const { verifyPassword } = await passwordModule();
    vi.mocked(verifyPassword).mockImplementation(
      async (password: string, stored: string) => password === GOOD && stored === PLACEHOLDER_HASH,
    );
  });
  afterEach(async () => {
    const real =
      await vi.importActual<typeof import("@/server/auth/password")>("@/server/auth/password");
    vi.mocked((await passwordModule()).verifyPassword).mockImplementation(real.verifyPassword);
  });
  const seed = () => seedUser("admin", { email: "admin@example.test" });
  const fail = (email = "admin@example.test") => login(email, WRONG);
  const limited = { ok: false, code: "rateLimited" };

  it("AC11 5 failures for an email: the 6th attempt is refused even with the correct password", async () => {
    await seed();
    for (let i = 0; i < 5; i++)
      expect((await fail()).result).toEqual({ ok: false, code: "invalidCredentials" });
    const sixth = await login("admin@example.test", GOOD);
    expect(sixth.result).toEqual(limited);
    expect(sixth.redirectTo).toBeUndefined();
    expect(jar.sets).toEqual([]);
    expect(await count("sessions")).toBe(0);
  });
  it("AC11 an unknown email is limited the same way (no enumeration through the limit)", async () => {
    for (let i = 0; i < 5; i++) await fail("ghost@example.test");
    expect((await fail("ghost@example.test")).result).toEqual(limited);
  });
  it("AC11 the limit is per email: another email is not affected", async () => {
    await seed();
    await seedUser("user", { email: "ana@example.test" });
    for (let i = 0; i < 5; i++) await fail();
    expect((await login("ana@example.test", GOOD)).redirectTo).toBe("/");
  });
  it("AC11 after the 15-minute window the correct password works again", async () => {
    await seed();
    for (let i = 0; i < 5; i++) await fail();
    vi.setSystemTime(new Date(NOW.getTime() + 14 * MINUTE + 59_000));
    expect((await login("admin@example.test", GOOD)).result).toEqual(limited);
    vi.setSystemTime(new Date(NOW.getTime() + 15 * MINUTE + 1000));
    expect((await login("admin@example.test", GOOD)).redirectTo).toBe("/");
  });
  it("AC11 the window starts at the first failure and does not slide", async () => {
    await seed();
    await fail();
    vi.setSystemTime(new Date(NOW.getTime() + 10 * MINUTE));
    for (let i = 0; i < 4; i++) await fail();
    vi.setSystemTime(new Date(NOW.getTime() + 15 * MINUTE + 1000));
    expect((await login("admin@example.test", GOOD)).redirectTo).toBe("/");
  });
  it("AC11 a success clears the email counter", async () => {
    await seed();
    for (let i = 0; i < 4; i++) await fail();
    expect((await login("admin@example.test", GOOD)).redirectTo).toBe("/");
    for (let i = 0; i < 5; i++)
      expect((await fail()).result).toEqual({ ok: false, code: "invalidCredentials" });
    expect((await fail()).result).toEqual(limited);
  });
  it("AC11 parallel attempts cannot exceed the limit: at most 5 are verified, the rest are refused", async () => {
    await seed();
    const { verifyPassword } = await passwordModule();
    const results = await Promise.all(Array.from({ length: 12 }, () => fail()));
    expect(vi.mocked(verifyPassword)).toHaveBeenCalledTimes(5);
    expect(
      results.filter((r) => (r.result as { code: string }).code === "rateLimited"),
    ).toHaveLength(7);
    // a correct password right after the burst is still refused
    expect((await login("admin@example.test", GOOD)).result).toEqual(limited);
    expect(await count("sessions")).toBe(0);
  });
  it("AC11 a correct password inside a parallel burst cannot sign in after the 5th reserved attempt", async () => {
    await seed();
    // Hold the five wrong attempts inside the slow hash check: reserved, not yet answered.
    const { verifyPassword } = await passwordModule();
    let release = () => {};
    const held = new Promise<boolean>((resolve) => (release = () => resolve(false)));
    for (let i = 0; i < 5; i++) vi.mocked(verifyPassword).mockImplementationOnce(() => held);
    const burst = Array.from({ length: 5 }, () => fail());
    await vi.waitFor(() => expect(vi.mocked(verifyPassword)).toHaveBeenCalledTimes(5));
    expect((await login("admin@example.test", GOOD)).result).toEqual(limited);
    release();
    await Promise.all(burst);
    expect(await count("sessions")).toBe(0);
  });
  it("AC11 a refused attempt is not counted against the address", async () => {
    await seed();
    jar.headers = { "x-forwarded-for": "203.0.113.9" };
    for (let i = 0; i < 5; i++) await fail();
    for (let i = 0; i < 10; i++) await fail(); // refused by the email limit
    const row = await (
      await getDb()
    )
      .collection("login_attempts")
      .findOne({ _id: `ip:${sha256("203.0.113.9")}` as never });
    expect(row?.count).toBe(5);
  });
  it("AC11 an attempt refused by the address limit does not lock the email for other addresses", async () => {
    await seed();
    jar.headers = { "x-forwarded-for": "203.0.113.9" };
    await (await getDb()).collection("login_attempts").insertOne({
      _id: `ip:${sha256("203.0.113.9")}` as never,
      count: 20,
      resetAt: new Date(NOW.getTime() + 15 * MINUTE),
    });
    for (let i = 0; i < 6; i++) expect((await fail()).result).toEqual(limited);
    jar.headers = { "x-forwarded-for": "198.51.100.7" };
    expect((await login("admin@example.test", GOOD)).redirectTo).toBe("/");
  });
  it("AC11 an error before the password verdict does not use up an attempt", async () => {
    await seed();
    jar.headers = { "x-forwarded-for": "203.0.113.9" };
    const { verifyPassword } = await passwordModule();
    vi.mocked(verifyPassword).mockRejectedValueOnce(new Error("blip"));
    expect((await fail()).result).toEqual({ ok: false, code: "serverError" });
    const rows = await (await getDb()).collection("login_attempts").find().toArray();
    expect(rows.map((r) => r.count)).toEqual([0, 0]);
  });
  it("AC11 a successful sign-in does not use up the attempts of the address", async () => {
    await seed();
    jar.headers = { "x-forwarded-for": "203.0.113.9" };
    for (let i = 0; i < 3; i++) await login("admin@example.test", GOOD);
    const row = await (
      await getDb()
    )
      .collection("login_attempts")
      .findOne({ _id: `ip:${sha256("203.0.113.9")}` as never });
    expect(row?.count).toBe(0);
  });
  it("AC11 the limit survives a server restart (it is stored, not in memory)", async () => {
    await seed();
    for (let i = 0; i < 5; i++) await fail();
    await closeDb(); // the connection is rebuilt from MONGODB_URI on the next call
    expect((await login("admin@example.test", GOOD)).result).toEqual(limited);
  });

  describe("per client address (first x-forwarded-for value)", () => {
    const from = (address: string) => {
      jar.headers = { "x-forwarded-for": `${address}, 10.0.0.1` };
    };
    it("AC11 20 failures from one address (any emails) block that address, even for a correct password", async () => {
      await seed();
      from("203.0.113.9");
      for (let i = 0; i < 20; i++) await fail(`ghost${i}@example.test`);
      expect((await login("admin@example.test", GOOD)).result).toEqual(limited);
      from("203.0.113.10");
      expect((await login("admin@example.test", GOOD)).redirectTo).toBe("/");
    });
    it("AC11 19 failures do not block the address", async () => {
      await seed();
      from("203.0.113.9");
      for (let i = 0; i < 19; i++) await fail(`ghost${i}@example.test`);
      expect((await login("admin@example.test", GOOD)).redirectTo).toBe("/");
    });
    it("AC11 a success clears the email counter only, not the address counter", async () => {
      await seed();
      from("203.0.113.9");
      for (let i = 0; i < 19; i++) await fail(`ghost${i}@example.test`);
      expect((await login("admin@example.test", GOOD)).redirectTo).toBe("/");
      await fail("ghost-last@example.test"); // the 20th failure
      expect((await login("admin@example.test", GOOD)).result).toEqual(limited);
    });
    it("AC11 without an address only the email limit applies", async () => {
      await seed();
      for (let i = 0; i < 25; i++) await fail(`ghost${i}@example.test`);
      expect((await login("admin@example.test", GOOD)).redirectTo).toBe("/");
    });
  });

  it("AC11 AC12 attempts are stored hashed: no email or address in login_attempts", async () => {
    await seed();
    jar.headers = { "x-forwarded-for": "203.0.113.9" };
    await fail();
    const rows = await (await getDb()).collection("login_attempts").find({}).toArray();
    expect(rows.map((r) => String(r._id)).sort()).toEqual(
      [`email:${sha256("admin@example.test")}`, `ip:${sha256("203.0.113.9")}`].sort(),
    );
    const text = JSON.stringify(rows);
    expect(text).not.toContain("admin@example.test");
    expect(text).not.toContain("203.0.113.9");
    for (const row of rows) {
      expect(row.count).toBe(1);
      expect(row.resetAt).toEqual(new Date(NOW.getTime() + 15 * MINUTE));
    }
  });
});

describe("S-018 AC12 no plain-text password anywhere", () => {
  it("AC12 not in the database, the logs or the results, for failures and successes", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => {}),
    );
    await admin();
    const results = [
      await login("admin@example.test", WRONG),
      await login("nobody@example.test", WRONG),
      await login("admin@example.test", PASSWORD),
    ];
    const db = await getDb();
    const stored: unknown[] = [];
    for (const c of await db.collections()) stored.push(await c.find({}).toArray());
    const logged = spies.flatMap((s) => s.mock.calls.map((c) => c.map(String).join(" ")));
    spies.forEach((s) => s.mockRestore());
    for (const secret of [PASSWORD, WRONG]) {
      expect(JSON.stringify(stored)).not.toContain(secret);
      expect(JSON.stringify(results)).not.toContain(secret);
      expect(logged.join("\n")).not.toContain(secret);
    }
    expect(logged.join("\n")).not.toContain("admin@example.test");
    expect(logged.join("\n")).not.toContain("nobody@example.test");
    expect((await db.collection("users").findOne({}))?.passwordHash).toMatch(/^scrypt\$/);
  });
});

describe("S-018 AC13 session cookie is hardened", () => {
  async function signIn() {
    await admin();
    await login("admin@example.test", PASSWORD);
    return jar.sets.find((c) => c.name === COOKIE_NAME)!;
  }
  it("AC13 is httpOnly, SameSite=Lax, path /, with a 30-day expiry", async () => {
    const cookie = await signIn();
    expect(cookie.options).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
    expect(cookie.options.expires).toEqual(new Date(NOW.getTime() + SESSION_MS));
  });
  it("AC13 is not `secure` over plain HTTP (localhost)", async () => {
    const cookie = await signIn();
    expect(cookie.options.secure ?? false).toBe(false);
  });
  it("AC13 is `secure` when the request came over HTTPS (x-forwarded-proto)", async () => {
    jar.headers = { "x-forwarded-proto": "https" };
    const cookie = await signIn();
    expect(cookie.options.secure).toBe(true);
  });
  it("AC13 the value is opaque: 43 random base64url characters, nothing readable", async () => {
    const cookie = await signIn();
    expect(cookie.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    for (const readable of ["admin", "example", PASSWORD, "scrypt"])
      expect(cookie.value).not.toContain(readable);
  });
  it("AC13 each sign-in gets a different token", async () => {
    await admin();
    await login("admin@example.test", PASSWORD);
    const first = jar.value;
    await login("admin@example.test", PASSWORD);
    expect(jar.value).not.toBe(first);
  });
  it("AC13 the database keeps only sha256(token), as the session id, with the same expiry", async () => {
    const cookie = await signIn();
    const sessions = await (await getDb()).collection("sessions").find({}).toArray();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]._id).toBe(sha256(cookie.value));
    expect(sessions[0].expiresAt).toEqual(new Date(NOW.getTime() + SESSION_MS));
    expect(JSON.stringify(sessions)).not.toContain(cookie.value);
  });
  it("AC13 a cookie the client edits (one character, or a guessed value) is refused", async () => {
    const cookie = await signIn();
    const { resolveSession } = await import("@/server/auth/session");
    expect(await resolveSession(cookie.value, NOW)).toMatchObject({
      email: "admin@example.test",
      role: "admin",
    });
    const flipped = cookie.value.slice(0, -1) + (cookie.value.endsWith("A") ? "B" : "A");
    expect(await resolveSession(flipped, NOW)).toBeNull();
    expect(await resolveSession("A".repeat(43), NOW)).toBeNull();
    expect(await resolveSession(sha256(cookie.value), NOW)).toBeNull(); // the stored id is not a credential
  });
});
