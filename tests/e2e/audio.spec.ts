import { expect, test } from "@playwright/test";

const REMOTE = "https://openbible.com/audio/david/";

// maxRedirects: 0 means these never reach the provider (no live network).
test("AC2 a chapter with no local file redirects to the original recording", async ({
  request,
}) => {
  const res = await request.get("/api/audio/BSB_43_Jhn_004_D.mp3", { maxRedirects: 0 });
  expect(res.status()).toBe(307);
  expect(res.headers()["location"]).toBe(`${REMOTE}BSB_43_Jhn_004_D.mp3`);
});

test("AC1 a local file is served from disk, with no redirect", async ({ request }) => {
  const res = await request.get("/api/audio/fixture.mp3", {
    maxRedirects: 0,
    headers: { Range: "bytes=0-9" },
  });
  expect(res.status()).toBe(206);
  expect(res.headers()["location"]).toBeUndefined();
});

for (const path of ["/api/audio/..%2fx.mp3", "/api/audio/x.wav"]) {
  test(`AC4 ${path} is a 404 with no redirect`, async ({ request }) => {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status()).toBe(404);
    expect(res.headers()["location"]).toBeUndefined();
  });
}
