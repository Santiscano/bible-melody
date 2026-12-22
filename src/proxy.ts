import { NextResponse, type NextRequest } from "next/server";

// ADR-0014: an OPTIMISTIC check only (cookie shape, no database). The authoritative check runs in
// every page, route handler and Server Action (src/server/auth/session.ts). Do not export `runtime`.
const SESSION_COOKIE = /(?:^|;\s*)bm_session=[A-Za-z0-9_-]{43}(?:;|$)/;

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/login") return NextResponse.next();
  // The songs API answers its own 401 (bearer token only, ADR-0010).
  if (pathname === "/api/songs" || pathname.startsWith("/api/songs/")) return NextResponse.next();
  // A Server Action POST: the action checks the session itself; a spoofed header only reaches that check.
  if (request.method === "POST" && request.headers.has("next-action")) return NextResponse.next();
  if (SESSION_COOKIE.test(request.headers.get("cookie") ?? "")) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: "unauthorized" },
      { status: 401, headers: { "cache-control": "no-store" } },
    );
  }
  return NextResponse.redirect(
    new URL(`/login?next=${encodeURIComponent(pathname + search)}`, request.url),
    307,
  );
}

export const config = { matcher: "/((?!_next/static|_next/image|favicon.ico).*)" };
