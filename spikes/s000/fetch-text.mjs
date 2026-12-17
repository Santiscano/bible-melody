// Throwaway spike script (S-000, AC2). Run: node --env-file=.env.local spikes/s000/fetch-text.mjs
// Prints metadata and shapes only; scripture goes to out/ (gitignored). Never prints the key.
import { mkdir, writeFile } from "node:fs/promises";

const key = process.env.YOUVERSION_APP_KEY;
if (!key) throw new Error("YOUVERSION_APP_KEY is empty");
const OUT = new URL("./out/", import.meta.url);
await mkdir(OUT, { recursive: true });

async function get(path) {
  const res = await fetch(`https://api.youversion.com${path}`, {
    headers: { "X-YVP-App-Key": key, Accept: "application/json" },
  });
  const body = await res.text();
  let json = null;
  try { json = JSON.parse(body); } catch { /* non-JSON error body */ }
  const limits = [...res.headers].filter(([k]) => /ratelimit|retry/i.test(k));
  console.log(res.status, path, limits.length ? JSON.stringify(limits) : "", res.ok ? "" : body.slice(0, 300));
  return { status: res.status, json };
}

async function listAll(extra) {
  const found = [];
  let token = "";
  for (let page = 0; page < 20; page++) {
    const { json } = await get(`/v1/bibles?language_ranges[]=en${extra}${token ? `&page_token=${encodeURIComponent(token)}` : ""}`);
    if (!json) break;
    found.push(...json.data);
    token = json.next_page_token;
    if (!token) break;
  }
  return found;
}

await get("/v1/bibles"); // expected 422: language filter is required
const licensed = await listAll("");
const all = await listAll("&all_available=true");
const licensedIds = new Set(licensed.map((b) => b.id));
console.log(`licensed=${licensed.length} all_available=${all.length}`);
for (const b of all.length ? all : licensed) {
  console.log(licensedIds.has(b.id) ? "*" : " ", b.id, b.abbreviation, "|", b.title);
}

const wanted = [...new Map([...licensed, ...all].map((b) => [b.id, b])).values()]
  .filter((b) => /^(easy|bsb|erv|web|webus|bbe|oeb|gnt|gnv|nirv|icb|cev)/i.test(b.abbreviation));
for (const b of wanted) {
  const { json: meta } = await get(`/v1/bibles/${b.id}`);
  if (meta) console.log("META", b.abbreviation, JSON.stringify({ copyright: meta.copyright, promo: meta.promotional_content?.slice(0, 400), books: meta.books?.length }));
  for (const format of ["text", "html"]) {
    const { json } = await get(`/v1/bibles/${b.id}/passages/JHN.1?format=${format}&include_headings=true&include_notes=true`);
    if (!json) continue;
    await writeFile(new URL(`${b.abbreviation}-JHN.1.${format}.json`, OUT), JSON.stringify(json, null, 2));
    console.log("SHAPE", b.abbreviation, format, Object.entries(json).map(([k, v]) => `${k}:${typeof v}(${String(v).length})`).join(" "));
  }
}
