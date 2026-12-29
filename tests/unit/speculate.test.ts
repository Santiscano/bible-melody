import { describe, expect, it } from "vitest";
import {
  follower,
  padded,
  speculate,
  spokenWords,
  withStamps,
  type Decoder,
} from "../../scripts/content/lib/speculate";

describe("S-044 AC2: words offered to the recognizer", () => {
  it("writes the text as Whisper does", () => {
    expect(spokenWords("“Go,” said the LORD; ‘see’ God’s land—now. He saw Him").join(" ")).toBe(
      "Go, said the Lord, see God's land, now. He saw him",
    );
  });

  const words = spokenWords(
    "Audio Bible Genesis chapter 1. In the beginning God created the heavens and the earth. Now the earth was formless and void, and darkness was over the deep.",
  );

  it("starts with the first words and goes on after what was heard", () => {
    const next = follower(words);
    expect(next("")).toMatch(/^ Audio Bible Genesis chapter 1\. In the/);
    expect(next(" Audio Bible Genesis, chapter 1. In the beginning")).toMatch(/^ God created/);
  });

  it("finishes a word and keeps its punctuation", () => {
    const next = follower(words);
    expect(next(" created the heavens and the ear")).toMatch(/^th\. Now the earth/);
    expect(next(" heavens and the earth")).toMatch(/^\. Now the earth/);
    expect(next(" heavens and the earth.")).toMatch(/^ Now the earth/);
  });

  it("goes on after a word heard differently, and keeps the place for the next part", () => {
    const next = follower(words);
    expect(next(" Now the earth was shapeless")).toMatch(/^ and void/);
    expect(next("")).toMatch(/^ and void/);
  });

  it("offers nothing when the words are not in the text", () => {
    expect(follower(words)(" something else entirely")).toBe("");
  });

  it("adds the time marks that Whisper always writes", () => {
    expect(withStamps([1], 100, [7])).toEqual([100, 7]);
    expect(withStamps([1, 100], 100, [7])).toEqual([7]);
    expect(withStamps([1, 100, 5, 130], 100, [7])).toEqual([130, 7]);
    expect(withStamps([1, 100, 5, 130, 130], 100, [7])).toEqual([7]);
  });
});

class FakeTensor {
  constructor(
    readonly type: string,
    readonly data: ArrayLike<unknown>,
    readonly dims: number[],
  ) {}
}
const VOCABULARY = 10;

/** A decoder that always writes `answer`, whatever it is offered. */
function fakeDecoder(answer: number[]) {
  const inputs: number[][] = [];
  const decoder = {
    outputNames: ["logits", "present.0.encoder.key", "cross_attentions.0"],
    run: async (feeds: Record<string, FakeTensor>) => {
      const ids = Array.from(feeds.input_ids.data as BigInt64Array, Number);
      inputs.push(ids);
      const logits = new Float32Array(ids.length * VOCABULARY);
      ids.forEach((id, i) => {
        // Right only while everything before is what it wrote, as a real model.
        const agreed = ids.slice(1, i + 1).every((t, k) => t === answer[k]);
        logits[i * VOCABULARY + (agreed ? (answer[i] ?? 0) : 9)] = 1;
      });
      // Two heads of three frames: each value says its head and its token.
      const attention = Float32Array.from({ length: 2 * ids.length * 3 }, (_, k) => {
        const head = Math.floor(k / (ids.length * 3));
        return head * 100 + (Math.floor(k / 3) % ids.length);
      });
      return {
        logits: new FakeTensor("float32", logits, [1, ids.length, VOCABULARY]),
        "cross_attentions.0": new FakeTensor("float32", attention, [1, 2, ids.length, 3]),
      };
    },
  };
  return { decoder: decoder as unknown as Decoder, inputs };
}

/** Writes one token at a time, like the library. */
async function write(decoder: Decoder, length: number) {
  const out: number[] = [];
  const attention: number[][] = [];
  let token = 1;
  for (let i = 0; i < length; i++) {
    const result = await decoder.run({
      input_ids: new FakeTensor("int64", BigInt64Array.from([BigInt(token)]), [1, 1]),
      use_cache_branch: new FakeTensor("bool", [i > 0], [1]),
    } as never);
    const logits = Array.from(result.logits.data as Float32Array);
    expect(result.logits.dims).toEqual([1, 1, VOCABULARY]);
    expect(result["present.0.encoder.key"]).toBeDefined();
    token = logits.indexOf(Math.max(...logits));
    out.push(token);
    attention.push(Array.from(result["cross_attentions.0"].data as Float32Array));
  }
  return { out, attention };
}

describe("S-044 AC2: the model decides every token", () => {
  const answer = [2, 3, 4, 5, 6, 7];

  it("writes the same with a right, a wrong or no offer", async () => {
    const offers = [
      (w: number[]) => answer.slice(w.length - 1),
      (w: number[]) => (w.length === 1 ? [2, 3, 8, 8, 8] : answer.slice(w.length - 1)),
      () => [],
    ];
    const passes = [];
    for (const offer of offers) {
      const { decoder } = fakeDecoder(answer);
      const count = speculate(decoder, offer);
      const { out, attention } = await write(decoder, answer.length);
      expect(out).toEqual(answer);
      expect(attention[3]).toEqual([3, 3, 3, 103, 103, 103]);
      passes.push(count.passes);
    }
    expect(passes).toEqual([1, 2, 6]);
  });

  it("starts again for every part", async () => {
    const { decoder, inputs } = fakeDecoder(answer);
    speculate(decoder, (w) => answer.slice(w.length - 1));
    await write(decoder, 3);
    expect((await write(decoder, 6)).out).toEqual(answer);
    expect(inputs).toHaveLength(2);
  });

  it("never offers more tokens than Whisper has places for (S-045)", async () => {
    const { decoder, inputs } = fakeDecoder(answer);
    speculate(decoder, () => Array<number>(500).fill(2));
    await write(decoder, 1);
    expect(inputs[0]).toHaveLength(448);
  });
});

describe("S-044 AC2: pass lengths on the graphics card", () => {
  it("fills up to the next known length and keeps the tokens", () => {
    expect(padded([5, 6])).toEqual([5, 6, ...Array<number>(30).fill(0)]);
    expect(padded(Array<number>(32).fill(7))).toHaveLength(32);
    expect(padded(Array<number>(33).fill(7))).toHaveLength(48);
  });

  it("leaves a list longer than every known length as it is", () => {
    expect(padded(Array<number>(449).fill(7))).toEqual(Array<number>(449).fill(7));
  });
});
