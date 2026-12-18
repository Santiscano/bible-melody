import { describe, expect, it } from "vitest";
import { recognizeParts, type AskChunk } from "../../scripts/content/lib/recognize-parts";

const RATE = 16_000;
/** One second of sound, one second of silence, repeated. */
const pcm = Float32Array.from({ length: 16 * RATE }, (_, i) =>
  Math.floor(i / RATE) % 2 === 0 ? Math.sin(i) * 0.5 : 0,
);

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

  it("AC3 keeps the first answer if the halves are impossible too", async () => {
    const ask: AskChunk = async () => [{ text: " Audio", timestamp: [99, 99] }];
    const words = await recognizeParts(pcm, [[0, 16 * RATE]], ask);
    expect(words).toEqual([{ text: " Audio", startMs: 99000, endMs: 99000 }]);
  });
});
