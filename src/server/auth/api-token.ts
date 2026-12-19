import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

const MIN_LENGTH = 32;
let warned = false;

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * `Authorization: Bearer <SONGS_API_TOKEN>`. Fails closed: when the server token is unset, empty or
 * shorter than 32 characters nothing is authorized. The value is never logged.
 */
export function isAuthorized(request: Request): boolean {
  const expected = process.env.SONGS_API_TOKEN;
  if (!expected || expected.length < MIN_LENGTH) {
    if (!warned) {
      warned = true;
      console.warn(
        `[songs-api] SONGS_API_TOKEN is not set or has under ${MIN_LENGTH} characters. Every request is refused.`,
      );
    }
    return false;
  }
  const sent = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!sent) return false;
  // Equal-length digests make the comparison constant time whatever the length sent.
  return timingSafeEqual(digest(sent), digest(expected));
}
