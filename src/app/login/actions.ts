"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { LoginResult } from "@/schemas/auth";
import { safeReturnPath } from "@/lib/return-path";
import { attemptLogin } from "@/server/auth/login";
import {
  hashToken,
  SESSION_COOKIE,
  sessionCookieOptions,
  TOKEN_SHAPE,
} from "@/server/auth/session-token";
import { deleteSession } from "@/server/repositories/sessions";

const field = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value : undefined;
};

/**
 * Public on purpose: it is the way in (AC5 lists it as such). Success sets the session cookie and
 * redirects to the validated return path (AC9); every failure is a result, never a throw.
 */
export async function loginAction(
  _previous: LoginResult | null,
  formData: FormData,
): Promise<LoginResult> {
  let next: string;
  try {
    const requestHeaders = await headers();
    const address = requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || undefined;
    const outcome = await attemptLogin(
      {
        email: field(formData, "email"),
        password: field(formData, "password"),
        next: field(formData, "next"),
      },
      { address, now: new Date() },
    );
    if (!outcome.ok) return outcome;
    const secure = requestHeaders.get("x-forwarded-proto") === "https";
    const jar = await cookies();
    // Signing in again replaces the session of this browser: do not leave the old one valid.
    const previous = jar.get(SESSION_COOKIE)?.value;
    if (previous && TOKEN_SHAPE.test(previous))
      await deleteSession(hashToken(previous)).catch((error: unknown) =>
        console.error(`[auth] old session kept: ${(error as Error)?.name ?? "Error"}`),
      );
    jar.set(SESSION_COOKIE, outcome.token, sessionCookieOptions(outcome.expiresAt, secure));
    next = safeReturnPath(outcome.next);
  } catch (error) {
    console.error(`[auth] login failed: ${(error as Error)?.name ?? "Error"}`);
    return { ok: false, code: "serverError" };
  }
  // Outside the try: redirect() works by throwing.
  redirect(next);
}

/** A form action (POST), never a GET link. Without a session it touches no data. */
export async function logoutAction(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  try {
    if (token && TOKEN_SHAPE.test(token)) await deleteSession(hashToken(token));
  } catch (error) {
    console.error(`[auth] logout failed: ${(error as Error)?.name ?? "Error"}`);
  }
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}
