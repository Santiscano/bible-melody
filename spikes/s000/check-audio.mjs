// Throwaway (S-000, AC3). Audio endpoints + licence state. Never prints the key.
const key = process.env.YOUVERSION_APP_KEY;
const trim = (v) => JSON.stringify(v, (k, x) => (typeof x === "string" && x.length > 160 ? `${x.slice(0, 160)}…(${x.length})` : x));
for (const p of [
  "/v1/audio-bibles?language_ranges[]=en&all_available=true", "/v1/audio-bibles?bible_id=2079", "/v1/audio-bibles?bible_id=3034",
  "/v1/licenses?bible_id=2079", "/v1/licenses?bible_id=3034",
]) {
  const r = await fetch(`https://api.youversion.com${p}`, { headers: { "X-YVP-App-Key": key, Accept: "application/json" } });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  console.log(r.status, p, "\n  ", trim(j).slice(0, 1800));
}
