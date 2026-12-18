import "server-only";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { remoteAudioUrl } from "@/server/domain/audio-source";

const SAFE_NAME = /^[A-Za-z0-9_-]+\.mp3$/;

/**
 * Serves a local chapter recording, with byte ranges so the browser can seek (ADR-0009).
 * When the file is missing, empty or unreadable, redirects (307) to the public-domain
 * recording at openbible.com (ADR-0009, Amendment 1). Invalid names are 404.
 */
export async function audioResponse(file: string, range: string | null): Promise<Response> {
  if (!SAFE_NAME.test(file)) return new Response(null, { status: 404 });
  const dir =
    process.env.AUDIO_DIR || join(/* turbopackIgnore: true */ process.cwd(), ".data", "audio");
  const path = join(dir, file);
  const size = await stat(path).then(
    (s) => (s.isFile() ? s.size : null),
    () => null,
  );
  if (!size) {
    return new Response(null, {
      status: 307,
      headers: { Location: remoteAudioUrl(file), "Cache-Control": "public, max-age=3600" },
    });
  }

  const headers = new Headers({
    "Accept-Ranges": "bytes",
    "Content-Type": "audio/mpeg",
    "Cache-Control": "private, max-age=3600",
  });
  const match = /^bytes=(\d*)-(\d*)$/.exec(range ?? "");
  if (!match || (match[1] === "" && match[2] === "")) {
    headers.set("Content-Length", String(size));
    return new Response(body(path, 0, size - 1), { headers });
  }
  const suffix = match[1] === "";
  const start = suffix ? Math.max(0, size - Number(match[2])) : Number(match[1]);
  const end = suffix || match[2] === "" ? size - 1 : Math.min(Number(match[2]), size - 1);
  if (start > end) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  }
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(body(path, start, end), { status: 206, headers });
}

const body = (path: string, start: number, end: number) =>
  Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream<Uint8Array>;
