import { afterEach, expect, it, vi } from "vitest";
import { getDb } from "@/server/db/client";

afterEach(() => vi.unstubAllEnvs());

it("S-001 AC2 names the missing variable", async () => {
  vi.stubEnv("MONGODB_URI", "");
  await expect(getDb()).rejects.toThrow(/MONGODB_URI/);
});
