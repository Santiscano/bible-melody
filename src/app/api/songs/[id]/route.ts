import { isAuthorized } from "@/server/auth/api-token";
import { getIngestionStatus } from "@/server/services/songs/ingestion";

/** Where a song is: ids, state, line count and failure reason only. Never lyrics. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isAuthorized(request))
    return Response.json(
      { error: "unauthorized" },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  try {
    const answer = await getIngestionStatus((await params).id);
    return answer ? Response.json(answer) : Response.json({ error: "notFound" }, { status: 404 });
  } catch (error) {
    console.error(`[songs-api] GET failed: ${(error as Error).name}`);
    return Response.json({ error: "serverError" }, { status: 500 });
  }
}
