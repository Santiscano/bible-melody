/** Largest id the form accepts (a signed 32-bit integer). */
const MAX_ID = 2_147_483_647;
const DIGITS = /^\d+$/;
const HOSTS = new Set(["lrclib.net", "www.lrclib.net"]);
const GET_PATH = /^\/api\/get\/(\d+)$/;

const asId = (digits: string): number | null => {
  if (!DIGITS.test(digits)) return null;
  const id = Number(digits);
  return Number.isSafeInteger(id) && id >= 1 && id <= MAX_ID ? id : null;
};

/**
 * The LRCLIB id in what the owner typed: digits, or a `https://lrclib.net/api/get/<id>` link
 * (`www.` allowed; a query is ignored). Pure parsing: nothing is fetched. Anything else is null.
 */
export function parseLrclibId(text: string): number | null {
  const value = text.trim();
  if (DIGITS.test(value)) return asId(value);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !HOSTS.has(url.hostname)) return null;
  if (url.username || url.password || url.port) return null;
  const match = GET_PATH.exec(url.pathname);
  return match ? asId(match[1]) : null;
}
