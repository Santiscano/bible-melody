/**
 * The "return to" path after login (AC9): only a same-origin relative path is honored. Anything
 * else (absolute or protocol-relative URLs, backslashes, control characters, the login page itself,
 * a malformed escape, a non-string) is the dashboard home. Decodes once, then resolves the path
 * against a dummy origin and requires the origin to stay the dummy one.
 */
export function safeReturnPath(raw: unknown): string {
  if (typeof raw !== "string" || raw === "") return "/";
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return "/";
  }
  if (/[\u0000-\u001f\u007f\\]/.test(decoded)) return "/";
  if (!decoded.startsWith("/") || decoded.startsWith("//")) return "/";
  let url: URL;
  try {
    url = new URL(decoded, "http://return.invalid");
  } catch {
    return "/";
  }
  if (url.origin !== "http://return.invalid") return "/";
  if (url.pathname === "/login" || url.pathname.startsWith("/login/")) return "/";
  const out = url.pathname + url.search;
  // `/.//host` normalizes to `//host`, which a browser reads as another origin.
  return out.startsWith("//") ? "/" : out;
}
