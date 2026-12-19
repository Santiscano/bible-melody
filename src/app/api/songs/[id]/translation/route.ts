import { after } from "next/server";
import { isAuthorized } from "@/server/auth/api-token";
import { requestTranslation } from "@/server/services/songs/auto-translation";

/**
 * Owner-triggered translation attempt for a song that waits for its Spanish. Token first, then
 * 404 / 409 / 202 / 200. The work runs after the response; answers carry reason codes only.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isAuthorized(request))
    return Response.json(
      { error: "unauthorized" },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  try {
    const result = await requestTranslation((await params).id, {
      schedule: (task) => after(task),
    });
    if (result.kind === "notFound") return Response.json({ error: "notFound" }, { status: 404 });
    if (result.kind === "notConfigured")
      return Response.json({ error: "translatorNotConfigured" }, { status: 409 });
    return Response.json(result.answer, { status: result.kind === "started" ? 202 : 200 });
  } catch (error) {
    console.error(`[songs-translate] POST failed: ${(error as Error).name}`);
    return Response.json({ error: "serverError" }, { status: 500 });
  }
}
