import "server-only";

/**
 * Who may add songs from the browser (ADR-0013): only when the server runs with
 * `SONGS_ADD_FROM_BROWSER=yes`, exactly. Anything else, or nothing, is off (fails closed). Read at
 * call time. S-018 swaps this check for an owner session. The value is never logged.
 */
export function isSongsAddEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.SONGS_ADD_FROM_BROWSER === "yes";
}
