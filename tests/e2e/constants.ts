// Shared by the e2e server script and the specs that need to know what it was started with.
import { tmpdir } from "node:os";
import { join } from "node:path";

// ---- S-018: seeded users (see server.ts) and the Playwright sign-in states (see auth.setup.ts) ----
export const ADMIN_EMAIL = "admin@e2e.test";
export const USER_EMAIL = "user@e2e.test";
/** Fixed 20-character test password of both seeded users (the minimum is 8). INVENTED, test only. */
export const E2E_PASSWORD = "e2e-password-0123456";
/** Saved by `auth.setup.ts` through the real login UI; the default project uses the admin one. */
export const AUTH_DIR = join("tests", "e2e", ".auth");
export const ADMIN_STATE = join(AUTH_DIR, "admin.json");
export const USER_STATE = join(AUTH_DIR, "user.json");
/** A visitor with no session. */
export const NO_SESSION = { cookies: [], origins: [] };

/** Fixed 40-character token the e2e server runs with: it must never reach a browser response. */
export const E2E_TOKEN = "e2e-token-".padEnd(40, "x");

/** S-046: the throwaway database of the running e2e server, for specs that publish a waiting song. */
export const MONGO_URI_FILE = join(tmpdir(), "bible-melody-e2e-mongo-uri.txt");

/** One JSON line per request the preloaded fetch fake saw (see `fake-network.mjs`). */
export const NETWORK_LOG = join(tmpdir(), "bible-melody-e2e-network.jsonl");

export type NetworkEntry = {
  url: string;
  host: string;
  /** `fixture`: answered from a fixture. `blocked`: refused (Gemini, or an unknown path on a guarded host). `passthrough`: any other host. */
  handled: "fixture" | "blocked" | "passthrough" | "dns-blocked";
};

/** The hosts the app must never really reach from a test. */
export const GUARDED_HOSTS = ["youtube.com", "lrclib.net", "googleapis.com"];

/** Video whose YouTube oEmbed answers 404 in the fake (-> failed / videoUnavailable). */
export const VIDEO_UNAVAILABLE = "NNNNNNNNNNN";
/** LRCLIB id that answers 404 in the fake (-> failed / lyricsNotFound). */
export const LRCLIB_MISSING = "404";
