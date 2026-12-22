import "server-only";
import { createHash, randomBytes } from "node:crypto";

export const SESSION_COOKIE = "bm_session";
/** Gate 2: 30 days, absolute (not sliding). */
export const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
/** 32 random bytes as base64url. */
export const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

export const newSessionToken = () => randomBytes(32).toString("base64url");
/** The session `_id`: the database never holds the token itself. */
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const hashKey = (value: string) => createHash("sha256").update(value).digest("hex");

export function sessionCookieOptions(expires: Date, secure: boolean) {
  return { httpOnly: true, sameSite: "lax" as const, path: "/", expires, secure };
}
