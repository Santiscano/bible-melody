import { audioResponse } from "@/server/services/audio";

export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  return audioResponse((await params).file, request.headers.get("range"));
}
