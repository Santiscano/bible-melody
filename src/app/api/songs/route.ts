import { after } from "next/server";
import { AddSongInput } from "@/schemas/songs";
import { isAuthorized } from "@/server/auth/api-token";
import { startIngestion } from "@/server/services/songs/ingestion";

const unauthorized = () =>
  Response.json(
    { error: "unauthorized" },
    { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
  );

const invalid = (fields: string[]) =>
  Response.json({ error: "invalidInput", fields }, { status: 422 });

/** Adds a song: answers 202 at once and fetches title and lyrics after the response. */
export async function POST(request: Request) {
  if (!isAuthorized(request)) return unauthorized();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return invalid(["body"]);
  }
  const parsed = AddSongInput.safeParse(body);
  // Field names only: the values may be anything and are never echoed.
  if (!parsed.success)
    return invalid([...new Set(parsed.error.issues.map((i) => String(i.path[0] ?? "body")))]);
  try {
    const { songId, status, started } = await startIngestion(parsed.data, {
      schedule: (task) => after(task),
    });
    return Response.json({ songId, status }, { status: started ? 202 : 200 });
  } catch (error) {
    console.error(`[songs-api] POST failed: ${(error as Error).name}`);
    return Response.json({ error: "serverError" }, { status: 500 });
  }
}
