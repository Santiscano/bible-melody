import "server-only";
import { getCurrentUser } from "./session";

export type SongsAddAccess = "admin" | "forbidden" | "unauthenticated";

/**
 * Who may add songs from the browser (ADR-0014, which supersedes ADR-0013's env flag): only a
 * signed-in user whose CURRENT stored role is `admin`. Fails closed.
 */
export async function getSongsAddAccess(): Promise<SongsAddAccess> {
  const user = await getCurrentUser();
  if (!user) return "unauthenticated";
  return user.role === "admin" ? "admin" : "forbidden";
}
