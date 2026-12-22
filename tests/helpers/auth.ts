// S-018 test helpers: an in-memory stand-in for the request cookies and headers of `next/headers`,
// and `signInAs(role)` that stores a user and a session in the test database and returns the cookie.
//
// Users and sessions are inserted RAW (ADR-0014 shapes: `sessions._id` is sha256(token), the token
// itself is never stored) so tests that only need "somebody is signed in" do not depend on the
// repositories or on scrypt.
//
// Usage in a test file (hoisted, same pattern as the `after()` stand-in of S-034):
//   vi.mock("next/headers", async () => (await import("../helpers/auth")).nextHeadersMock);
import { createHash, randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { getDb } from "@/server/db/client";

export const COOKIE_NAME = "bm_session";
/** Session lifetime decided at Gate 2: 30 days, absolute. */
export const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
/** 32 random bytes as base64url: 43 characters (ADR-0014). */
export const newToken = () => randomBytes(32).toString("base64url");

export type SetCall = { name: string; value: string; options: Record<string, unknown> };

/** What the "browser" holds, plus a record of every cookie the server set or deleted. */
export const jar = {
  /** Value of the `bm_session` cookie the next request carries (undefined: no cookie). */
  value: undefined as string | undefined,
  /** Extra request headers (e.g. `x-forwarded-for`, `x-forwarded-proto`). */
  headers: {} as Record<string, string>,
  sets: [] as SetCall[],
  deletes: [] as string[],
};

export function resetJar() {
  jar.value = undefined;
  jar.headers = {};
  jar.sets = [];
  jar.deletes = [];
}

/** `cookies().set(name, value, options)` or `cookies().set({ name, value, ...options })`. */
function recordSet(...args: unknown[]) {
  const [first, value, options] = args;
  const call: SetCall =
    typeof first === "object" && first !== null
      ? (() => {
          const { name, value: v, ...rest } = first as Record<string, unknown>;
          return { name: String(name), value: String(v), options: rest };
        })()
      : { name: String(first), value: String(value), options: (options ?? {}) as never };
  jar.sets.push(call);
  if (call.name === COOKIE_NAME) jar.value = call.value;
}

function recordDelete(...args: unknown[]) {
  const [first] = args;
  const name =
    typeof first === "object" && first !== null ? (first as { name: string }).name : first;
  jar.deletes.push(String(name));
  if (name === COOKIE_NAME) jar.value = undefined;
}

/** Drop-in replacement of the `next/headers` module. */
export const nextHeadersMock = {
  cookies: async () => ({
    get: (name: string) =>
      name === COOKIE_NAME && jar.value !== undefined ? { name, value: jar.value } : undefined,
    has: (name: string) => name === COOKIE_NAME && jar.value !== undefined,
    getAll: () => (jar.value === undefined ? [] : [{ name: COOKIE_NAME, value: jar.value }]),
    set: recordSet,
    delete: recordDelete,
  }),
  headers: async () => new Headers(jar.headers),
};

export type Role = "admin" | "user";
export type SignedIn = {
  token: string;
  /** `bm_session=<token>`: the `Cookie` request header value. */
  cookie: string;
  userId: ObjectId;
  email: string;
  role: Role;
  sessionId: string;
};

let counter = 0;
export const PLACEHOLDER_HASH = "scrypt$17$8$1$c2FsdHNhbHRzYWx0c2FsdA$aGFzaGhhc2hoYXNoaGFzaA";

export async function seedUser(
  role: Role,
  over: { email?: string; passwordHash?: string; createdAt?: Date } = {},
) {
  const db = await getDb();
  const user = {
    _id: new ObjectId(),
    email: over.email ?? `${role}-${++counter}@example.test`,
    passwordHash: over.passwordHash ?? PLACEHOLDER_HASH,
    role,
    createdAt: over.createdAt ?? new Date(),
  };
  await db.collection("users").insertOne(user as never);
  return user;
}

/**
 * Creates a user with `role` and a live session, puts the cookie in the jar (unless
 * `putInJar: false`) and returns it. `expiresAt` defaults to now + 30 days.
 */
export async function signInAs(
  role: Role,
  over: { email?: string; expiresAt?: Date; putInJar?: boolean } = {},
): Promise<SignedIn> {
  const user = await seedUser(role, over.email ? { email: over.email } : {});
  const token = newToken();
  const now = new Date();
  const sessionId = sha256(token);
  await (await getDb()).collection("sessions").insertOne({
    _id: sessionId,
    userId: user._id,
    createdAt: now,
    expiresAt: over.expiresAt ?? new Date(now.getTime() + SESSION_MS),
  } as never);
  if (over.putInJar !== false) jar.value = token;
  return {
    token,
    cookie: `${COOKIE_NAME}=${token}`,
    userId: user._id,
    email: user.email,
    role,
    sessionId,
  };
}

/** A `Request` that carries the jar's cookie (route handlers read the `Cookie` header). */
export function requestWithJar(url: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  if (jar.value !== undefined) headers.set("cookie", `${COOKIE_NAME}=${jar.value}`);
  return new Request(url, { ...init, headers });
}

/** Whole content of every collection except the auth ones: used to prove nothing was written. */
export async function learnerDataSnapshot(): Promise<Record<string, unknown[]>> {
  const db = await getDb();
  const out: Record<string, unknown[]> = {};
  for (const c of await db.collections()) {
    if (["users", "sessions", "login_attempts"].includes(c.collectionName)) continue;
    out[c.collectionName] = await c.find({}).sort({ _id: 1 }).toArray();
  }
  return out;
}

/** The `redirect()` stand-in for `next/navigation`: throws an error that carries the target. */
export const redirectMock = (url: string) => {
  throw Object.assign(new Error("NEXT_REDIRECT"), { redirectTo: url });
};

/** Runs `run` and returns the target of the `redirect()` it triggered (undefined: none). */
export async function redirectOf(run: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await run();
  } catch (error) {
    return (error as { redirectTo?: string }).redirectTo;
  }
  return undefined;
}
