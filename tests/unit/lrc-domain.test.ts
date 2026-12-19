import { describe, expect, it } from "vitest";
import { parseLrc, repeatsOnce } from "@/server/domain/lrc";

// AC11: the LRC parser moves to src/server/domain unchanged (same cases as tests/unit/songs.test.ts).
describe("S-034 AC11 parseLrc and repeatsOnce live in the server domain, unchanged", () => {
  it("AC11 makes lines that end where the next timestamp starts, even an empty one", () => {
    const lrc =
      "[ar:Someone]\n[00:01.50] First line \n[00:03.00]\n[00:04.25]Second line\n[01:06.000]Third";
    expect(parseLrc(lrc, 70_000)).toEqual([
      { idx: 0, startMs: 1500, endMs: 3000, textEn: "First line" },
      { idx: 1, startMs: 4250, endMs: 66_000, textEn: "Second line" },
      { idx: 2, startMs: 66_000, endMs: 70_000, textEn: "Third" },
    ]);
  });
  it("AC11 joins lines that share a timestamp", () => {
    expect(parseLrc("[00:01.00]One\n[00:01.00]two\n[00:03.00]Three", 10_000)).toEqual([
      { idx: 0, startMs: 1000, endMs: 3000, textEn: "One two" },
      { idx: 1, startMs: 3000, endMs: 7000, textEn: "Three" },
    ]);
  });
  it("AC11 translates a repeated line once and spreads it", () => {
    const lines = [
      { ref: "a.0", textEn: "Same line" },
      { ref: "a.1", textEn: "Other" },
      { ref: "a.2", textEn: " same  LINE " },
    ];
    const { unique, spread } = repeatsOnce(lines);
    expect(unique.map((l) => l.ref)).toEqual(["a.0", "a.1"]);
    expect(
      spread([
        { ref: "a.0", textEs: "Igual" },
        { ref: "a.1", textEs: "Otra" },
      ]).map((t) => [t.ref, t.textEs]),
    ).toEqual([
      ["a.0", "Igual"],
      ["a.1", "Otra"],
      ["a.2", "Igual"],
    ]);
  });
});
