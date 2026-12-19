import { afterEach, describe, expect, it, vi } from "vitest";
import { runIngestion } from "@/server/services/songs/ingestion";

vi.mock("@/server/repositories/song-ingestions", async (original) => ({
  ...(await original<typeof import("@/server/repositories/song-ingestions")>()),
  findRunningRequest: vi.fn(() => {
    throw new Error("secret lyric line from a third-party body");
  }),
}));

afterEach(() => vi.restoreAllMocks());

describe("S-034 AC12 runIngestion logs only error names", () => {
  it("AC12 a database error before the fetch does not reject and logs only its name", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(runIngestion("dQw4w9WgXcQ", 1)).resolves.toBeUndefined();
    expect(error.mock.calls).toEqual([["[songs-api] dQw4w9WgXcQ attempt 1: Error"]]);
  });
});
