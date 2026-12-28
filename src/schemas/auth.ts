import { ObjectId } from "mongodb";
import { z } from "zod";

/** ADR-0014: the only two roles. MongoDB enforces the same enum through the `users` validator. */
export const Role = z.enum(["admin", "user"]);
export type Role = z.infer<typeof Role>;

export const Email = z.string().trim().toLowerCase().email().max(254);
/** Ops command rule (owner, 2026-12-28): 8 to 128 characters, no composition rules. */
export const Password = z.string().min(8).max(128);

export const UserDoc = z.object({
  _id: z.instanceof(ObjectId),
  email: Email,
  passwordHash: z.string().startsWith("scrypt$"),
  role: Role,
  createdAt: z.date(),
  updatedAt: z.date().optional(),
});
export type UserDoc = z.infer<typeof UserDoc>;

/** `_id` is sha256(token) as hex: the token itself is never stored. */
export const SessionDoc = z.object({
  _id: z.string().regex(/^[0-9a-f]{64}$/),
  userId: z.instanceof(ObjectId),
  createdAt: z.date(),
  expiresAt: z.date(),
});
export type SessionDoc = z.infer<typeof SessionDoc>;

/** `_id` is `email:<sha256 hex>` or `ip:<sha256 hex>`: no email or address is stored in the clear. */
export const LoginAttemptDoc = z.object({
  _id: z.string().regex(/^(email|ip):[0-9a-f]{64}$/),
  /** 0 after an attempt is given back. */
  count: z.number().int().nonnegative(),
  resetAt: z.date(),
});
export type LoginAttemptDoc = z.infer<typeof LoginAttemptDoc>;

/** What the app sees of the signed-in user. */
export const SessionUser = z.object({ id: z.string(), email: Email, role: Role });
export type SessionUser = z.infer<typeof SessionUser>;

/** Login only bounds the password: a short one is simply wrong (AC10). */
export const LoginInput = z.object({
  email: Email,
  password: z.string().min(1).max(128),
  next: z.string().max(512).optional(),
});
export type LoginInput = z.infer<typeof LoginInput>;

/** Success redirects, so there is no `ok: true` result. */
export type LoginResult = {
  ok: false;
  code: "invalidCredentials" | "rateLimited" | "invalidInput" | "serverError";
};
