// Shared by the e2e server script and the specs that need to know what it was started with.
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Fixed 40-character token the e2e server runs with: it must never reach a browser response. */
export const E2E_TOKEN = "e2e-token-".padEnd(40, "x");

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
