import { requireRequestUser } from "@/server/auth/session";
import { audioResponse } from "@/server/services/audio";

export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const user = await requireRequestUser(request);
  if (user instanceof Response) return user;
  return audioResponse((await params).file, request.headers.get("range"));
}
