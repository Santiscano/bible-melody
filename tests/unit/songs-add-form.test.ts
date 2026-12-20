// S-038 AC2 + AC4: the browser form's strings become the SAME `AddSongInput` the API validates.
import { describe, expect, it } from "vitest";
import { AddSongInput, toAddSongInput, VideoId } from "@/schemas/songs";

const valid = {
  youtubeUrl: "https://www.youtube.com/watch?v=abcDEF12_-x",
  lrclib: "9001",
};

describe("S-038 AC2 optional fields", () => {
  it("AC2 the two required fields alone are valid", () => {
    expect(toAddSongInput(valid)).toEqual({
      ok: true,
      input: { youtubeUrl: valid.youtubeUrl, lrclibId: 9001 },
    });
  });
  it("AC2 empty or blank optional fields are valid and absent", () => {
    const result = toAddSongInput({ ...valid, title: "", artist: "   ", offsetMs: "" });
    expect(result).toEqual({ ok: true, input: { youtubeUrl: valid.youtubeUrl, lrclibId: 9001 } });
    if (result.ok) {
      expect(Object.keys(result.input).sort()).toEqual(["lrclibId", "youtubeUrl"]);
    }
  });
  it("AC2 title, artist and offset are sent along (trimmed, offset as a number)", () => {
    expect(
      toAddSongInput({ ...valid, title: "  My Title ", artist: "My Artist", offsetMs: "1500" }),
    ).toEqual({
      ok: true,
      input: {
        youtubeUrl: valid.youtubeUrl,
        lrclibId: 9001,
        title: "My Title",
        artist: "My Artist",
        offsetMs: 1500,
      },
    });
  });
  it.each([
    ["-10000", -10000],
    ["10000", 10000],
    ["+250", 250],
    ["0", 0],
    ["-1", -1],
  ])("AC2 offset %j is within the API limits", (text, value) => {
    expect(toAddSongInput({ ...valid, offsetMs: text })).toMatchObject({
      ok: true,
      input: { offsetMs: value },
    });
  });
  it("AC2 an LRCLIB link gives the same id as the digits", () => {
    expect(toAddSongInput({ ...valid, lrclib: "https://lrclib.net/api/get/9001" })).toEqual(
      toAddSongInput(valid),
    );
  });
  it("AC2 keys the browser adds on its own are ignored, not rejected", () => {
    expect(toAddSongInput({ ...valid, $ACTION_ID_abc123: "", $ACTION_KEY: "k" })).toEqual({
      ok: true,
      input: { youtubeUrl: valid.youtubeUrl, lrclibId: 9001 },
    });
  });
  it("AC2 the output always satisfies the API schema (one source of rules)", () => {
    const result = toAddSongInput({ ...valid, title: "T", artist: "A", offsetMs: "-200" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(AddSongInput.safeParse(result.input).success).toBe(true);
  });
});

describe("S-038 AC4 field errors name the field with the problem", () => {
  const fieldsOf = (raw: Record<string, string | undefined>) => {
    const result = toAddSongInput(raw);
    expect(result.ok).toBe(false);
    return result.ok ? [] : [...result.fields].sort();
  };

  it.each([
    ["another host", "https://example.com/watch?v=abcDEF12_-x"],
    ["no video id", "https://www.youtube.com/watch"],
    ["an id of the wrong length", "https://www.youtube.com/watch?v=short"],
    ["not a link", "hello"],
    ["empty", ""],
    ["a lookalike host", "https://www.youtube.com.evil.com/watch?v=abcDEF12_-x"],
  ])("AC4 YouTube link: %s", (_name, youtubeUrl) => {
    expect(fieldsOf({ ...valid, youtubeUrl })).toEqual(["youtubeUrl"]);
  });
  it("AC4 a missing YouTube link", () => {
    expect(fieldsOf({ lrclib: "9001" })).toEqual(["youtubeUrl"]);
  });
  it.each(["", "   ", "0", "-3", "abc", "12.5", "https://evil.com/api/get/123"])(
    "AC4 LRCLIB entry %j maps to the lrclibId field",
    (lrclib) => {
      expect(fieldsOf({ ...valid, lrclib })).toEqual(["lrclibId"]);
    },
  );
  it("AC4 a missing LRCLIB entry", () => {
    expect(fieldsOf({ youtubeUrl: valid.youtubeUrl })).toEqual(["lrclibId"]);
  });
  it.each(["20000", "-10001", "10001", "abc", "1.5", "12ms", "--5"])(
    "AC4 offset %j is out of range or not a number",
    (offsetMs) => {
      expect(fieldsOf({ ...valid, offsetMs })).toEqual(["offsetMs"]);
    },
  );
  it("AC4 a title or artist over 200 characters", () => {
    expect(fieldsOf({ ...valid, title: "t".repeat(201) })).toEqual(["title"]);
    expect(fieldsOf({ ...valid, artist: "a".repeat(201) })).toEqual(["artist"]);
    expect(toAddSongInput({ ...valid, title: "t".repeat(200), artist: "a".repeat(200) }).ok).toBe(
      true,
    );
  });
  it("AC4 a text over 500 characters is refused whatever the field", () => {
    expect(fieldsOf({ ...valid, title: "t".repeat(501) })).toEqual(["title"]);
    expect(
      fieldsOf({ ...valid, youtubeUrl: `https://www.youtube.com/watch?v=${"a".repeat(600)}` }),
    ).toEqual(["youtubeUrl"]);
  });
  it("AC4 several problems are all reported, each once", () => {
    expect(
      fieldsOf({ youtubeUrl: "nope", lrclib: "0", title: "t".repeat(201), offsetMs: "99999" }),
    ).toEqual(["lrclibId", "offsetMs", "title", "youtubeUrl"]);
  });
  it("AC4 the answer carries field names only, never the typed values", () => {
    const result = toAddSongInput({ ...valid, youtubeUrl: "https://secret.example/x" });
    expect(JSON.stringify(result)).not.toContain("secret.example");
  });
});

describe("S-038 shared pieces", () => {
  it("AC4 VideoId is exported and accepts exactly 11 word characters or dashes", () => {
    expect(VideoId.safeParse("abcDEF12_-x").success).toBe(true);
    expect(VideoId.safeParse("abc").success).toBe(false);
    expect(VideoId.safeParse("abcDEF12_-xy").success).toBe(false);
    expect(VideoId.safeParse("abc DEF12_-").success).toBe(false);
  });
  it("AC2 the API's own schema is unchanged (strict, same bounds)", () => {
    const base = { youtubeUrl: valid.youtubeUrl, lrclibId: 9001 };
    expect(AddSongInput.safeParse({ ...base, extra: 1 }).success).toBe(false);
    expect(AddSongInput.safeParse({ ...base, offsetMs: 10001 }).success).toBe(false);
    expect(AddSongInput.safeParse({ ...base, lrclibId: "9001" }).success).toBe(true);
  });
});
