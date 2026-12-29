import "server-only";
import { cache } from "react";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role, SessionUser } from "@/schemas/auth";
import { deleteSession, findSession } from "../repositories/sessions";
import { findUserRoleById } from "../repositories/users";
import { hashToken, SESSION_COOKIE, TOKEN_SHAPE } from "./session-token";

/**
 * The only place that turns a session cookie into a user (ADR-0014). Every call reads the session
 * and the user from the database, so the CURRENT stored role decides (AC15). Never wrap it in
 * `use cache`: that would keep a stale role.
 */
export async function resolveSession(
  token: string | undefined,
  now: Date,
): Promise<SessionUser | null> {
  if (!token || !TOKEN_SHAPE.test(token)) return null; // no database access
  const id = hashToken(token);
  const session = await findSession(id);
  if (!session || session.expiresAt <= now) return null;
  const user = await findUserRoleById(session.userId);
  if (!user) {
    await deleteSession(id); // the user was deleted: sign out for good
    return null;
  }
  return { id: session.userId.toHexString(), email: user.email, role: user.role };
}

/** Deduplicated inside one render pass only (React `cache`); actions and handlers read afresh. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  // cookies() can also resolve while Next prerenders for a link; the clock waits for the request.
  await io();
  return resolveSession(token, new Date());
});

/** Pages: no session means the login screen. Call before reading any learner data. */
export async function requirePageUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export type ActionUser =
  { ok: true; user: SessionUser } | { ok: false; code: "unauthenticated" | "forbidden" };

/** Server Actions: first line, before parsing input or touching any data. */
export async function requireActionUser(role?: Role): Promise<ActionUser> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, code: "unauthenticated" };
  if (role && user.role !== role) return { ok: false, code: "forbidden" };
  return { ok: true, user };
}

function cookieOf(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return undefined;
}

/** Route handlers: the user, or a `401 { error: "unauthorized" }` response (never a redirect). */
export async function requireRequestUser(request: Request): Promise<SessionUser | Response> {
  const user = await resolveSession(cookieOf(request, SESSION_COOKIE), new Date());
  return (
    user ??
    Response.json(
      { error: "unauthorized" },
      { status: 401, headers: { "cache-control": "no-store" } },
    )
  );
}
