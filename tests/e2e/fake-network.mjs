// Preloaded into the e2e `next start` process (NODE_OPTIONS=--import <this file>). It replaces
// `globalThis.fetch` before Next boots, so the server side of the app never reaches YouTube, LRCLIB
// or Gemini: it answers oEmbed and LRCLIB from the repository fixtures (INVENTED lyrics) and refuses
// everything else on those hosts. A second guard makes any real connection to those hosts fail at
// DNS, so even a fetch that bypasses this fake (a patched or captured original) cannot leave.
// Every decision is appended to E2E_NETWORK_LOG as one JSON line, so the specs can prove it.
import { appendFileSync, readFileSync } from "node:fs";
import dns from "node:dns";

const FIXTURES = new URL("../fixtures/songs/", import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, FIXTURES), "utf8"));
const oembed = read("oembed-abcDEF12_-x.json");
const lrclib = read("lrclib-9001.json");

const LOG = process.env.E2E_NETWORK_LOG;
const GUARDED = ["youtube.com", "lrclib.net", "googleapis.com"];
const VIDEO_UNAVAILABLE = "NNNNNNNNNNN";
const LRCLIB_MISSING = 404;

const guarded = (host) => GUARDED.some((g) => host === g || host.endsWith(`.${g}`));
const log = (url, host, handled) => {
  if (LOG) appendFileSync(LOG, `${JSON.stringify({ url, host, handled })}\n`);
};
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return realFetch(input, init);
  }
  const host = url.hostname;
  if (!guarded(host)) {
    log(raw, host, "passthrough");
    return realFetch(input, init);
  }
  if (host === "www.youtube.com" && url.pathname === "/oembed") {
    log(raw, host, "fixture");
    const video = new URL(
      url.searchParams.get("url") ?? "https://invalid.invalid/",
    ).searchParams.get("v");
    return video === VIDEO_UNAVAILABLE ? json({ error: "Not Found" }, 404) : json(oembed);
  }
  const lrclibId = url.pathname.match(/^\/api\/get\/(\d+)$/)?.[1];
  if (host === "lrclib.net" && lrclibId) {
    log(raw, host, "fixture");
    return Number(lrclibId) === LRCLIB_MISSING
      ? json(
          { statusCode: 404, name: "TrackNotFound", message: "Failed to find specified track" },
          404,
        )
      : json({ ...lrclib, id: Number(lrclibId) });
  }
  log(raw, host, "blocked");
  throw new Error(`e2e fake network: ${host} is not reachable from tests`);
};

// Belt and braces: a connection that skips the fake above still cannot resolve these hosts.
const lookup = dns.lookup;
dns.lookup = function (hostname, ...rest) {
  if (typeof hostname === "string" && guarded(hostname)) {
    log(`dns://${hostname}`, hostname, "dns-blocked");
    const callback = rest.at(-1);
    const error = Object.assign(new Error(`getaddrinfo ENOTFOUND ${hostname}`), {
      code: "ENOTFOUND",
      hostname,
    });
    if (typeof callback === "function") return void queueMicrotask(() => callback(error));
    throw error;
  }
  return lookup.call(this, hostname, ...rest);
};
