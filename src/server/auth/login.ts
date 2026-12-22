import "server-only";
import { LoginInput, type LoginResult } from "@/schemas/auth";
import { clearFailures, activeFailures, recordFailure } from "../repositories/login-attempts";
import { insertSession } from "../repositories/sessions";
import { findUserByEmail } from "../repositories/users";
import { DUMMY_HASH, verifyPassword } from "./password";
import { hashKey, hashToken, newSessionToken, SESSION_MS } from "./session-token";

/** Gate 2: 5 failures per email, 20 per client address, within 15 minutes. */
const WINDOW_MS = 15 * 60 * 1000;
const EMAIL_LIMIT = 5;
const ADDRESS_LIMIT = 20;

export type LoginOutcome =
  | { ok: true; token: string; expiresAt: Date; next: string | undefined }
  | Extract<LoginResult, { ok: false }>;

/**
 * Checks a sign-in and, on success, stores the session (the caller sets the cookie). Every
 * failure (bad input, unknown email, wrong password) is the same `invalidCredentials`, the hash
 * check runs once in all of them, and the limits are checked first so a locked email or address is
 * refused even with the right password. `address` is the first x-forwarded-for value, if any.
 */
export async function attemptLogin(
  raw: { email: unknown; password: unknown; next?: unknown },
  { address, now }: { address?: string; now: Date },
): Promise<LoginOutcome> {
  const parsed = LoginInput.safeParse({
    email: raw.email,
    password: raw.password,
    ...(typeof raw.next === "string" && { next: raw.next }),
  });
  if (!parsed.success) return { ok: false, code: "invalidCredentials" };
  const { email, password, next } = parsed.data;

  const emailKey = `email:${hashKey(email)}`;
  const addressKey = address ? `ip:${hashKey(address)}` : undefined;
  const [emailFailures, addressFailures] = await Promise.all([
    activeFailures(emailKey, now),
    addressKey ? activeFailures(addressKey, now) : 0,
  ]);
  if (emailFailures >= EMAIL_LIMIT || addressFailures >= ADDRESS_LIMIT) {
    console.warn("[auth] rate limited");
    return { ok: false, code: "rateLimited" };
  }

  const user = await findUserByEmail(email);
  const valid = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) {
    await recordFailure(emailKey, now, WINDOW_MS);
    if (addressKey) await recordFailure(addressKey, now, WINDOW_MS);
    console.warn("[auth] login failed");
    return { ok: false, code: "invalidCredentials" };
  }

  await clearFailures(emailKey); // the address counter stays: it counts failures of anybody
  const token = newSessionToken();
  const expiresAt = new Date(now.getTime() + SESSION_MS);
  await insertSession({ _id: hashToken(token), userId: user._id, createdAt: now, expiresAt });
  return { ok: true, token, expiresAt, next };
}
