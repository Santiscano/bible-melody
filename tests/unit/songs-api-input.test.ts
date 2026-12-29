import { describe, expect, it } from "vitest";
import { AddSongInput } from "@/schemas/songs";

const ok = { youtubeUrl: "https://www.youtube.com/watch?v=abcDEF12_-x", lrclibId: 9001 };
const fieldsOf = (input: unknown) => {
  const r = AddSongInput.safeParse(input);
  return r.success ? null : [...new Set(r.error.issues.map((i) => String(i.path[0])))];
};

describe("S-034 AddSongInput", () => {
  it("AC1 accepts a YouTube link and an LRCLIB id", () => {
    expect(AddSongInput.parse(ok)).toEqual(ok);
  });
  it("AC5 accepts the LRCLIB id as a numeric string", () => {
    expect(AddSongInput.parse({ ...ok, lrclibId: "9001" }).lrclibId).toBe(9001);
  });
  it.each([
    ["another host", "https://evil.com/watch?v=abcDEF12_-x"],
    ["a lookalike host", "https://youtube.com.evil.com/watch?v=abcDEF12_-x"],
    ["a playlist", "https://www.youtube.com/playlist?list=PLabcDEF12_-xyz"],
    ["a channel", "https://www.youtube.com/channel/abcDEF12_-x"],
    ["plain text", "my favorite song"],
    ["an empty string", ""],
    ["a non-string", 42],
  ])("AC5 names youtubeUrl when the link is %s", (_n, youtubeUrl) => {
    expect(fieldsOf({ ...ok, youtubeUrl })).toEqual(["youtubeUrl"]);
  });
  it.each([
    ["letters", "abc"],
    ["digits and letters", "12ab"],
    ["empty", ""],
    ["zero", 0],
    ["negative", -4],
    ["a fraction", 1.5],
    ["null", null],
  ])("AC5 names lrclibId when it is %s", (_n, lrclibId) => {
    expect(fieldsOf({ ...ok, lrclibId })).toEqual(["lrclibId"]);
  });
  it("AC5 names lrclibId when it is missing, and youtubeUrl when that is missing", () => {
    // S-036 AC6: without an id, title and artist would do, so they are missing too.
    expect(fieldsOf({ youtubeUrl: ok.youtubeUrl })).toEqual(["lrclibId", "title", "artist"]);
    expect(fieldsOf({ lrclibId: 1 })).toEqual(["youtubeUrl"]);
  });
  it("AC5 refuses fields it does not know (strict)", () => {
    expect(AddSongInput.safeParse({ ...ok, admin: true }).success).toBe(false);
  });
  it("AC2 keeps title, artist and offsetMs", () => {
    const input = { ...ok, title: "T", artist: "A", offsetMs: 1500 };
    expect(AddSongInput.parse(input)).toEqual(input);
  });
  it.each([-20_000, 0, 600_000])("AC2, S-047 AC3 accepts offsetMs %i", (offsetMs) => {
    expect(AddSongInput.safeParse({ ...ok, offsetMs }).success).toBe(true);
  });
  it.each([1e20, 1.5, "100"])("AC2 refuses offsetMs %s and names it", (offsetMs) => {
    expect(fieldsOf({ ...ok, offsetMs })).toEqual(["offsetMs"]);
  });
  it.each([["title"], ["artist"]])("AC2 refuses an empty or oversized %s", (field) => {
    expect(fieldsOf({ ...ok, [field]: "   " })).toEqual([field]);
    expect(fieldsOf({ ...ok, [field]: "x".repeat(201) })).toEqual([field]);
  });
});
