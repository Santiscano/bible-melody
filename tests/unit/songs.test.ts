import { describe, expect, it } from "vitest";
import { parseLrc, repeatsOnce } from "../../scripts/content/lib/lrc";
import { embedProblem, parseYouTubeId } from "@/lib/youtube";
import { LyricLine } from "@/schemas/content";
import { song } from "../helpers/fixtures";

const id = "abcDEF12_-x";

describe("S-011 AC1 YouTube links", () => {
  it.each([
    `https://www.youtube.com/watch?v=${id}`,
    `https://youtube.com/watch?feature=share&v=${id}&t=30`,
    `https://m.youtube.com/watch?v=${id}`,
    `https://youtu.be/${id}?si=xyz`,
    `https://www.youtube.com/embed/${id}`,
  ])("keeps only the video id of %s", (url) => {
    expect(parseYouTubeId(url)).toBe(id);
  });
  it.each([
    `https://evil.com/watch?v=${id}`,
    `https://youtube.com.evil.com/watch?v=${id}`,
    `https://www.youtube.com/watch?v=short`,
    `https://www.youtube.com/channel/${id}`,
    `ftp://youtube.com/watch?v=${id}`,
    `javascript:alert(1)`,
    "not a link",
  ])("refuses %s", (url) => {
    expect(parseYouTubeId(url)).toBeNull();
  });
});

describe("S-011 AC1 synced lyrics", () => {
  it("makes lines that end where the next timestamp starts, even an empty one", () => {
    const lrc =
      "[ar:Someone]\n[00:01.50] First line \n[00:03.00]\n[00:04.25]Second line\n[01:06.000]Third";
    expect(parseLrc(lrc, 70_000)).toEqual([
      { idx: 0, startMs: 1500, endMs: 3000, textEn: "First line" },
      { idx: 1, startMs: 4250, endMs: 66_000, textEn: "Second line" },
      { idx: 2, startMs: 66_000, endMs: 70_000, textEn: "Third" },
    ]);
  });
  it("repeats a line that has several timestamps, in time order", () => {
    const lrc = "[00:01.00][00:09.00]Chorus\n[00:05.00]Verse";
    expect(parseLrc(lrc, 20_000).map((l) => [l.startMs, l.textEn])).toEqual([
      [1000, "Chorus"],
      [5000, "Verse"],
      [9000, "Chorus"],
    ]);
  });
  it("gives the last line four seconds when the song is longer", () => {
    expect(parseLrc("[00:10.00]End", 60_000)[0].endMs).toBe(14_000);
  });
  it("a stored line must end after it starts", () => {
    const line = song.lines[0];
    expect(LyricLine.safeParse(line).success).toBe(true);
    expect(LyricLine.safeParse({ ...line, endMs: line.startMs }).success).toBe(false);
  });
  it("joins lines that share a timestamp, so no line lasts zero time", () => {
    expect(parseLrc("[00:01.00]One\n[00:01.00]two\n[00:03.00]Three", 10_000)).toEqual([
      { idx: 0, startMs: 1000, endMs: 3000, textEn: "One two" },
      { idx: 1, startMs: 3000, endMs: 7000, textEn: "Three" },
    ]);
  });
  it("gives the last line its default length when the song seems shorter than the lyrics", () => {
    expect(parseLrc("[01:00.00]Late", 50_000)[0].endMs).toBe(64_000);
  });
});

describe("S-011 AC6 why a video does not play", () => {
  it("asks to open the app as localhost when YouTube refuses an IP address", () => {
    expect(embedProblem(150, "127.0.0.1")).toBe("use-localhost");
    expect(embedProblem(153, "127.0.0.1")).toBe("use-localhost");
  });
  it("otherwise says the video is not available", () => {
    expect(embedProblem(150, "localhost")).toBe("unavailable");
    expect(embedProblem(100, "127.0.0.1")).toBe("unavailable");
  });
});

describe("S-011 AC1 a repeated lyric line is translated once", () => {
  const lines = [
    { ref: "s.0", n: 1, textEn: "Holy, holy" },
    { ref: "s.1", n: 2, textEn: "You are near" },
    { ref: "s.2", n: 3, textEn: "holy,  holy " },
  ];
  it("sends each different line once and gives every repeat the same Spanish", () => {
    const { unique, spread } = repeatsOnce(lines);
    expect(unique.map((l) => l.ref)).toEqual(["s.0", "s.1"]);
    const done = spread([
      { ref: "s.0", textEs: "Santo, santo", phrasePairs: [] },
      { ref: "s.1", textEs: "Estás cerca", phrasePairs: [] },
    ]);
    expect(done.map((t) => [t.ref, t.textEs])).toEqual([
      ["s.0", "Santo, santo"],
      ["s.1", "Estás cerca"],
      ["s.2", "Santo, santo"],
    ]);
  });
});
