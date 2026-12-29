// S-018 AC14 AC15 and the shared session helper (`src/server/auth/session.ts`): the only place that
// turns a cookie into a user. Every read goes to the database, so the CURRENT role always decides.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/server/db/client";
import { setupTestDb } from "../helpers/db";
import {
  COOKIE_NAME,
  jar,
  newToken,
  redirectOf,
  requestWithJar,
  resetJar,
  seedUser,
  sha256,
  signInAs,
} from "../helpers/auth";

vi.mock("next/headers", async () => (await import("../helpers/auth")).nextHeadersMock);
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (await import("../helpers/auth")).redirectMock,
}));

const request = vi.hoisted(() => ({ io: async (): Promise<void> => {} }));
vi.mock("next/cache", async (original) => ({
  ...(await original<typeof import("next/cache")>()),
  io: () => request.io(),
}));

setupTestDb();

const NOW = new Date("2026-12-22T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const session = () => import("@/server/auth/session");
const gate = () => import("@/server/auth/songs-add-gate");
const count = async (name: string) => (await getDb()).collection(name).countDocuments();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  resetJar();
});
afterEach(() => {
  vi.useRealTimers();
  request.io = async () => {};
});

describe("getCurrentUser while Next prerenders", () => {
  it("reads the clock only after io(), so a prerendered time never decides about a session", async () => {
    await signInAs("admin");
    const { getCurrentUser } = await session();
    expect(await getCurrentUser()).not.toBeNull();
    request.io = async () => void vi.setSystemTime(new Date(NOW.getTime() + 365 * DAY));
    expect(await getCurrentUser()).toBeNull(); // expired at the time of the real request
  });
});

describe("S-018 session helper: resolveSession", () => {
  it("AC15 returns the stored user (id, email, role) for a live session", async () => {
    const me = await signInAs("admin");
    const { resolveSession } = await session();
    expect(await resolveSession(me.token, NOW)).toEqual({
      id: me.userId.toHexString(),
      email: me.email,
      role: "admin",
    });
  });
  it("AC4 no token, or a token of the wrong shape, is null WITHOUT touching the database", async () => {
    const { resolveSession } = await session();
    vi.stubEnv("MONGODB_URI", undefined); // any database access would throw
    try {
      for (const bad of [undefined, "", "short", "A".repeat(44), `${"A".repeat(42)}!`])
        expect(await resolveSession(bad, NOW)).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("AC5 an unknown token is null", async () => {
    await signInAs("admin");
    expect(await (await session()).resolveSession(newToken(), NOW)).toBeNull();
  });
  it("AC5 an expired session is null", async () => {
    const me = await signInAs("admin", { expiresAt: new Date(NOW.getTime() - 1) });
    expect(await (await session()).resolveSession(me.token, NOW)).toBeNull();
  });
  it("AC15 a session whose user was deleted is null and the session row is removed", async () => {
    const me = await signInAs("admin");
    await (await getDb()).collection("users").deleteOne({ _id: me.userId });
    expect(await (await session()).resolveSession(me.token, NOW)).toBeNull();
    expect(await count("sessions")).toBe(0);
  });
  it("AC15 a role changed after sign-in is seen on the very next check", async () => {
    const me = await signInAs("admin");
    const { resolveSession } = await session();
    expect((await resolveSession(me.token, NOW))?.role).toBe("admin");
    await (
      await getDb()
    )
      .collection("users")
      .updateOne({ _id: me.userId }, { $set: { role: "user" } });
    expect((await resolveSession(me.token, NOW))?.role).toBe("user");
  });
});

describe("S-018 AC15 the add-songs access follows the stored role", () => {
  it("AC15 admin -> admin; a demoted admin is `forbidden` at once", async () => {
    const me = await signInAs("admin");
    const { getSongsAddAccess } = await gate();
    expect(await getSongsAddAccess()).toBe("admin");
    await (
      await getDb()
    )
      .collection("users")
      .updateOne({ _id: me.userId }, { $set: { role: "user" } });
    expect(await getSongsAddAccess()).toBe("forbidden");
  });
  it("AC15 a deleted user is `unauthenticated` (signed out)", async () => {
    const me = await signInAs("admin");
    await (await getDb()).collection("users").deleteOne({ _id: me.userId });
    expect(await (await gate()).getSongsAddAccess()).toBe("unauthenticated");
  });
  it("AC7 a promoted user becomes admin on the next call", async () => {
    const me = await signInAs("user");
    const { getSongsAddAccess } = await gate();
    expect(await getSongsAddAccess()).toBe("forbidden");
    await (
      await getDb()
    )
      .collection("users")
      .updateOne({ _id: me.userId }, { $set: { role: "admin" } });
    expect(await getSongsAddAccess()).toBe("admin");
  });
  it("AC4 no cookie -> unauthenticated; an unknown or expired session -> unauthenticated", async () => {
    const { getSongsAddAccess } = await gate();
    expect(await getSongsAddAccess()).toBe("unauthenticated");
    jar.value = newToken();
    expect(await getSongsAddAccess()).toBe("unauthenticated");
    await signInAs("admin", { expiresAt: new Date(NOW.getTime() - DAY) });
    expect(await getSongsAddAccess()).toBe("unauthenticated");
  });
});

describe("S-018 helpers by caller kind", () => {
  it("AC4 requirePageUser redirects to /login without a session and returns the user with one", async () => {
    const { requirePageUser } = await session();
    expect(await redirectOf(() => requirePageUser())).toBe("/login");
    const me = await signInAs("user");
    expect(await requirePageUser()).toMatchObject({ email: me.email, role: "user" });
  });
  it("AC5 requireActionUser: unauthenticated / forbidden / ok", async () => {
    const { requireActionUser } = await session();
    expect(await requireActionUser()).toEqual({ ok: false, code: "unauthenticated" });
    await signInAs("user");
    expect(await requireActionUser()).toMatchObject({ ok: true, user: { role: "user" } });
    expect(await requireActionUser("admin")).toEqual({ ok: false, code: "forbidden" });
    await signInAs("admin");
    expect(await requireActionUser("admin")).toMatchObject({ ok: true, user: { role: "admin" } });
  });
  it("AC5 requireRequestUser reads the Cookie header and answers 401 JSON without redirecting", async () => {
    const { requireRequestUser } = await session();
    const refused = await requireRequestUser(new Request("http://localhost/api/audio/a.mp3"));
    expect(refused).toBeInstanceOf(Response);
    expect((refused as Response).status).toBe(401);
    expect((refused as Response).headers.get("location")).toBeNull();
    expect(await (refused as Response).json()).toEqual({ error: "unauthorized" });
    const me = await signInAs("user");
    const ok = await requireRequestUser(requestWithJar("http://localhost/api/audio/a.mp3"));
    expect(ok).toMatchObject({ email: me.email, role: "user" });
  });
  it("AC5 requireRequestUser finds the session cookie among others", async () => {
    const me = await signInAs("admin", { putInJar: false });
    const request = new Request("http://localhost/x", {
      headers: { cookie: `a=1; ${COOKIE_NAME}=${me.token}; b=2` },
    });
    expect(await (await session()).requireRequestUser(request)).toMatchObject({ email: me.email });
  });
});

describe("S-018 AC14 logout invalidates the session", () => {
  const actions = () => import("@/app/login/actions");

  it("AC14 deletes the session server-side, clears the cookie and goes to /login", async () => {
    const me = await signInAs("admin");
    expect(await redirectOf(async () => (await actions()).logoutAction())).toBe("/login");
    expect(await count("sessions")).toBe(0);
    expect(jar.deletes).toContain(COOKIE_NAME);
    expect(jar.value).toBeUndefined();
    expect(await (await getDb()).collection("users").countDocuments({ _id: me.userId })).toBe(1);
  });
  it("AC14 only that session is deleted: another device of the same user stays signed in", async () => {
    const me = await signInAs("admin");
    const otherToken = newToken();
    await (await getDb()).collection("sessions").insertOne({
      _id: sha256(otherToken) as never,
      userId: me.userId,
      createdAt: NOW,
      expiresAt: new Date(NOW.getTime() + DAY),
    });
    await redirectOf(async () => (await actions()).logoutAction());
    expect(await (await session()).resolveSession(otherToken, NOW)).toMatchObject({
      email: me.email,
    });
  });
  it("AC14 replaying the old cookie is refused by the page helper, the handler helper and an action", async () => {
    const me = await signInAs("admin");
    await redirectOf(async () => (await actions()).logoutAction());
    jar.value = me.token; // the attacker still has the old cookie
    const { requirePageUser, requireRequestUser, requireActionUser, resolveSession } =
      await session();
    expect(await resolveSession(me.token, NOW)).toBeNull();
    expect(await redirectOf(() => requirePageUser())).toBe("/login");
    expect(
      (await requireRequestUser(requestWithJar("http://localhost/api/audio/a.mp3"))) as Response,
    ).toMatchObject({ status: 401 });
    expect(await requireActionUser()).toEqual({ ok: false, code: "unauthenticated" });
    expect(await (await gate()).getSongsAddAccess()).toBe("unauthenticated");
  });
  it("AC14 without a session it still redirects to /login and touches no data", async () => {
    await seedUser("admin");
    const before = [await count("users"), await count("sessions")];
    expect(await redirectOf(async () => (await actions()).logoutAction())).toBe("/login");
    expect([await count("users"), await count("sessions")]).toEqual(before);
  });
  it("AC14 with an unknown token it redirects and leaves other sessions alone", async () => {
    const me = await signInAs("admin", { putInJar: false });
    jar.value = newToken();
    expect(await redirectOf(async () => (await actions()).logoutAction())).toBe("/login");
    expect(await (await session()).resolveSession(me.token, NOW)).not.toBeNull();
  });
  it("AC14 logout is a Server Action behind a form, not a GET route", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const routes: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (name === "route.ts") routes.push(path);
      }
    };
    walk("src/app");
    for (const route of routes) {
      expect(route.toLowerCase(), route).not.toMatch(/logout|signout|sign-out/);
      expect(readFileSync(route, "utf8"), route).not.toMatch(/logout|deleteSession/i);
    }
    const text = readFileSync("src/app/login/actions.ts", "utf8");
    expect(text.trimStart().startsWith('"use server"')).toBe(true);
    expect(text).toMatch(/export async function logoutAction/);
  });
});
