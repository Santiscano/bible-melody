import "server-only";
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

// ADR-0014: scrypt N=2^17, r=8, p=1, 64-byte key, 16-byte salt, stored as
// `scrypt$<log2 N>$<r>$<p>$<salt b64url>$<hash b64url>` so the parameters can be raised later.
const LOG_N = 17;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
const MAX_MEMORY = 256 * 1024 * 1024;
/** Parameters read from a stored hash are bounded so a corrupt row cannot ask for unbounded work. */
const MAX_LOG_N = 20;

const derive = (password: string, salt: Buffer, length: number, options: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, length, options, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );

const options = (logN: number, r: number, p: number): ScryptOptions => ({
  N: 2 ** logN,
  r,
  p,
  maxmem: MAX_MEMORY,
});

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await derive(password, salt, KEY_LENGTH, options(LOG_N, R, P));
  return `scrypt$${LOG_N}$${R}$${P}$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

/** False (never throws) for a wrong password and for a malformed stored hash. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  try {
    const [scheme, logN, r, p, salt, hash] = stored.split("$");
    if (scheme !== "scrypt" || !salt || !hash) return false;
    const params = [logN, r, p].map(Number);
    if (!params.every((n) => Number.isInteger(n) && n > 0) || params[0] > MAX_LOG_N) return false;
    const expected = Buffer.from(hash, "base64url");
    if (expected.length === 0) return false;
    const actual = await derive(
      password,
      Buffer.from(salt, "base64url"),
      expected.length,
      options(params[0], params[1], params[2]),
    );
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/**
 * A well-formed hash of a random password nobody knows. Unknown emails are verified against it so
 * a login costs the same scrypt run whether or not the email exists (AC10).
 */
export const DUMMY_HASH =
  "scrypt$17$8$1$Zap__h1TvvTIkIIo13Q5Dg$crzW8H4swoY77qrMJLZfxwUdhxDqiAJH2WON1aNCJGqPJiD7cgqR5gcRwQ42wZz9aw9ygDmufovsYRmcTBR0uA";
