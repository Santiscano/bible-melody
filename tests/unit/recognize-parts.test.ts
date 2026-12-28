import { describe, expect, it } from "vitest";
import { recognizeParts, type AskChunk } from "../../scripts/content/lib/recognize-parts";

const RATE = 16_000;
/** One second of sound, one second of silence, repeated. */
const pcm = Float32Array.from({ length: 16 * RATE }, (_, i) =>
  Math.floor(i / RATE) % 2 === 0 ? Math.sin(i) * 0.5 : 0,
);

describe("S-014 AC-2 recognizer hears again a stretch it left out", () => {
  const title = { text: " Title.", timestamp: [0.2, 0.8] as [number, number] };
  const three = [2.2, 2.5, 2.8].map((s, i) => ({
    text: ` w${i}`,
    timestamp: [s, s + 0.2] as [number, number],
  }));

  it("fills the speech after the title, cutting in the pause after it", async () => {
    const lengths: number[] = [];
    const ask: AskChunk = async (chunk) => {
      lengths.push(chunk.length / RATE);
      return lengths.length === 1
        ? [title, { text: " End", timestamp: [14.2, 14.8] }]
        : [...three, { text: " mid", timestamp: [8.2, 8.6] }];
    };
    const words = await recognizeParts(pcm, [[0, 16 * RATE]], ask);
    expect(words.map((w) => w.text)).toEqual([" Title.", " w0", " w1", " w2", " mid", " End"]);
    // Cut in the first silence (1 to 2 s), up to the next word heard.
    const cut = words[1].startMs - 2200;
    expect(cut).toBeGreaterThanOrEqual(1000);
    expect(cut).toBeLessThan(2000);
    expect(cut + lengths[1] * 1000).toBeLessThanOrEqual(14_200);
  });
  const said = (text: string, seconds: number) => ({
    text,
    timestamp: [seconds, seconds + 0.4] as [number, number],
  });
  const answers = (...list: ReturnType<typeof said>[][]): AskChunk => {
    let n = 0;
    return async () => list[n++] ?? [];
  };
  const triple = [said(" a", 0.2), said(" b", 0.8), said(" c", 1.4)];

  it("fills speech left out before the first word", async () => {
    const ask = answers([said(" late", 10.2), said(" end", 14.2)], triple);
    const words = await recognizeParts(pcm, [[0, 16 * RATE]], ask);
    expect(words.map((w) => w.text)).toEqual([" a", " b", " c", " late", " end"]);
  });
  it("fills two separate stretches of the same part", async () => {
    const ask = answers([said(" x", 0.2), said(" y", 8.2)], triple, triple);
    const words = await recognizeParts(pcm, [[0, 16 * RATE]], ask);
    const texts = [" x", " a", " b", " c", " y", " a", " b", " c"];
    expect(words.map((w) => w.text)).toEqual(texts);
  });
  it("leaves a long silence alone", async () => {
    const quiet = pcm.map((x, i) => (i < 2 * RATE ? x : 0));
    let asked = 0;
    const ask: AskChunk = async () => {
      asked += 1;
      return [title];
    };
    await recognizeParts(quiet, [[0, 16 * RATE]], ask);
    expect(asked).toBe(1);
  });
  it("ignores a closing quote with a wrong time", async () => {
    let asked = 0;
    const ask: AskChunk = async () => {
      asked += 1;
      return [
        ...[0, 4, 8, 12].map((s) => ({ text: " w", timestamp: [s, s + 1] as [number, number] })),
        { text: '."', timestamp: [15.9, 15.9] },
      ];
    };
    expect(await recognizeParts(pcm, [[0, 16 * RATE]], ask)).toHaveLength(5);
    expect(asked).toBe(1);
  });
  it("keeps the first answer when the second one brings almost nothing", async () => {
    const ask: AskChunk = async () => [title];
    expect(await recognizeParts(pcm, [[0, 16 * RATE]], ask)).toHaveLength(1);
  });
});

describe("S-027 recognizer retries impossible output", () => {
  it("AC3 keeps a part whose word times fit inside it", async () => {
    const ask: AskChunk = async () => [{ text: " Hi", timestamp: [1, 1.4] }];
    const words = await recognizeParts(pcm, [[0, 16 * RATE]], ask);
    expect(words).toEqual([{ text: " Hi", startMs: 1000, endMs: 1400 }]);
  });

  it("AC3 splits a part in two at a silence when a word ends after the part", async () => {
    const lengths: number[] = [];
    const ask: AskChunk = async (chunk) => {
      const seconds = chunk.length / RATE;
      lengths.push(seconds);
      // The whole part comes back with a time past its end, as Whisper did on ROM.2.
      return seconds === 16
        ? [{ text: " Audio", timestamp: [28.2, 28.2] }]
        : [{ text: " Word", timestamp: [0.2, 0.6] }];
    };
    const words = await recognizeParts(pcm, [[0, 16 * RATE]], ask);
    expect(lengths[0]).toBe(16);
    expect(lengths.slice(1).reduce((a, b) => a + b, 0)).toBeCloseTo(16);
    expect(words).toHaveLength(2);
    expect(words[0].startMs).toBe(200);
    // The second half is shifted by where it starts, which is in a silence.
    const cut = lengths[1] * 1000;
    expect(words[1].startMs).toBe(Math.round(cut + 200));
    expect(Math.floor(cut / 1000) % 2).toBe(1);
  });

  it("AC3 shifts the words of a later part by where it starts", async () => {
    const ask: AskChunk = async () => [{ text: " Hi", timestamp: [1, 1.4] }];
    const words = await recognizeParts(
      pcm,
      [
        [0, 8 * RATE],
        [8 * RATE, 16 * RATE],
      ],
      ask,
    );
    expect(words.map((w) => w.startMs)).toEqual([1000, 9000]);
  });

  it("AC3 rejects halves when a word of the first half falls after the cut", async () => {
    const ask: AskChunk = async (chunk) => {
      const seconds = chunk.length / RATE;
      if (seconds === 16) return [{ text: " Audio", timestamp: [28.2, 28.2] }];
      // A first half that ends near 5 s answering at 7 s: inside the part, past the cut.
      return seconds < 8
        ? [{ text: " Late", timestamp: [7, 7.4] }]
        : [{ text: " Word", timestamp: [0.2, 0.6] }];
    };
    const words = await recognizeParts(pcm, [[0, 16 * RATE]], ask);
    expect(words).toEqual([{ text: " Audio", startMs: 28200, endMs: 28200 }]);
  });

  it("S-014 AC2 splits again only the half that is still impossible", async () => {
    const lengths: number[] = [];
    const ask: AskChunk = async (chunk) => {
      const seconds = chunk.length / RATE;
      lengths.push(seconds);
      // As in PSA.113: the start only makes sense in short pieces.
      return seconds > 4 && lengths.length < 3
        ? [{ text: " Audio", timestamp: [28.2, 28.2] }]
        : [{ text: " Word", timestamp: [0.2, 0.6] }];
    };
    const words = await recognizeParts(pcm, [[0, 16 * RATE]], ask);
    expect(words.map((w) => w.text)).toEqual([" Word", " Word", " Word"]);
    expect(lengths).toHaveLength(5);
  });
  it("S-014 AC2 keeps what the good half heard when the other never makes sense", async () => {
    const good = [0.2, 0.8, 1.4].map((s) => ({
      text: " Word",
      timestamp: [s, s + 0.4] as [number, number],
    }));
    const isStart = (chunk: Float32Array) => chunk[1] === pcm[1] && chunk[2] === pcm[2];
    const ask: AskChunk = async (chunk) =>
      isStart(chunk) ? [{ text: " Audio", timestamp: [28.2, 28.2] }] : good;
    const words = await recognizeParts(pcm, [[0, 16 * RATE]], ask);
    expect(words.length).toBeGreaterThanOrEqual(3);
    expect(words.every((w) => w.text === " Word")).toBe(true);
  });
  it("AC3 keeps the first answer if the halves are impossible too", async () => {
    const ask: AskChunk = async () => [{ text: " Audio", timestamp: [99, 99] }];
    const words = await recognizeParts(pcm, [[0, 16 * RATE]], ask);
    expect(words).toEqual([{ text: " Audio", startMs: 99000, endMs: 99000 }]);
  });
});
