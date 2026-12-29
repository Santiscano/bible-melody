// Faster speech recognition with the same answer. Whisper writes one token per pass. The text of
// the chapter is known, so many tokens can be offered in one pass: the model still decides every
// token by itself, and the first one it does not agree with drops the rest of the offer.

/** Words of the text as Whisper usually writes them. */
export function spokenWords(text: string): string[] {
  return (
    text
      .replace(/["“”()]/g, "")
      .replace(/[‘’]/g, "'")
      .replace(/(^|\s)'+|'+(?=\s|$|[,.;:?!])/g, "$1")
      .replace(/\s*[—–]\s*/g, ", ")
      .replace(/[;:]/g, ",")
      .replace(/\bLORD\b/g, "Lord")
      .replace(/\bGOD\b/g, "God")
      // The capitals that honor God in the middle of a sentence are not heard.
      .replace(
        /([^.?!\s]\s+)(He|Him|His|Himself|You|Your|Yours|My|Me|Mine|Myself|One|Who)\b/g,
        (_, a, b) => a + b.toLowerCase(),
      )
      .split(/\s+/)
      .filter(Boolean)
  );
}

const plain = (word: string) => word.toLowerCase().replace(/[^a-z0-9]/g, "");
const LOOK_BACK = 5;
const OFFER = 30; // words
const PLACES = 448; // the most tokens a Whisper decoder takes

/**
 * Follows what has been heard through the text and says what probably comes next.
 * It keeps the place between parts, because they are heard in order.
 */
export function follower(words: readonly string[]) {
  const known = words.map(plain);
  let place = 0;
  return (heard: string): string => {
    const said = heard.split(/\s+/).filter((w) => plain(w));
    if (!said.length) return ` ${words.slice(place, place + OFFER).join(" ")}`;
    const last = said[said.length - 1];
    const before = said.slice(-1 - LOOK_BACK, -1).map(plain);
    let best = { score: 0, at: -1, rest: "" };
    for (let at = 0; at < known.length; at++) {
      let back = 0;
      while (back < before.length && known[at - 1 - back] === before[before.length - 1 - back])
        back++;
      const same = known[at] === plain(last);
      const start = !same && known[at].startsWith(plain(last));
      if (!same && back < (start ? 1 : 2)) continue;
      const score = back * 10 + (same ? 9 : start ? 5 : 0) - Math.abs(at - place) / 50;
      if (score <= best.score) continue;
      const ending = /[^a-z0-9]*$/i.exec(words[at])![0];
      const closed = /[^a-z0-9]$/i.test(heard);
      const rest = same ? (closed ? "" : ending) : start ? words[at].slice(last.length) : "";
      best = { score, at, rest };
    }
    if (best.at < 0) return "";
    place = best.at + 1;
    return `${best.rest} ${words.slice(place, place + OFFER).join(" ")}`;
  };
}

/**
 * Whisper opens with the time 0.00 and writes the time between two phrases twice. `stamps` is the
 * first token that is a time, and `words` the tokens that probably follow.
 */
export function withStamps(written: readonly number[], stamps: number, words: number[]): number[] {
  if (written.length === 1) return [stamps, ...words];
  const [before, last] = written.slice(-2);
  return last >= stamps && before < stamps && written.length > 2 ? [last, ...words] : words;
}

export type Tensor = { data: unknown; dims: readonly number[] };
export type TensorClass = new (type: never, data: never, dims: number[]) => Tensor;
export type Run = (
  feeds: Record<string, Tensor>,
  outputs?: string[],
) => Promise<Record<string, Tensor>>;
export type Decoder = { run: Run; outputNames: readonly string[] };

/**
 * Replaces the pass of a Whisper decoder (batch of 1, first input of 1 token). `offer` gets the
 * tokens written so far and returns the ones that probably follow. `run` can be another copy of the
 * decoder. Returns a count of real passes.
 */
export function speculate(
  decoder: Decoder,
  offer: (tokens: number[]) => number[],
  run: Run = decoder.run.bind(decoder),
) {
  // The cache is 110 MB that nobody reads: every pass starts from the beginning.
  const cache = decoder.outputNames.filter((name) => name.startsWith("present"));
  const wanted = decoder.outputNames.filter((name) => !name.startsWith("present"));
  const count = { passes: 0, tokens: 0 };
  let first: Record<string, Tensor> = {};
  let written: number[] = [];
  let offered: number[] = [];
  let result: Record<string, Tensor> = {};

  decoder.run = async (feeds) => {
    const input = feeds.input_ids;
    const cached = (feeds.use_cache_branch.data as ArrayLike<unknown>)[0];
    const token = Number((input.data as BigInt64Array)[0]);
    count.tokens++;
    if (cached) written.push(token);
    else [first, written, offered] = [feeds, [token], []];
    if (offered[written.length - 1] !== token) {
      offered = [...written, ...offer(written)].slice(0, PLACES);
      const ids = BigInt64Array.from(offered, BigInt);
      const TensorOf = input.constructor as TensorClass;
      // The branch without a cache is the one that takes many tokens.
      result = await run(
        {
          ...first,
          input_ids: new TensorOf("int64" as never, ids as never, [1, offered.length]),
        },
        wanted,
      );
      count.passes++;
    }
    const out: Record<string, Tensor> = {};
    for (const name of wanted) out[name] = row(result[name], written.length - 1);
    // Only handed back to this function, which does not read it.
    const Empty = result[wanted[0]].constructor as TensorClass;
    for (const name of cache)
      out[name] = new Empty("float32" as never, new Float32Array(1) as never, [1, 1, 1, 1]);
    return out;
  };
  return count;
}

/** One token of `[..., tokens, size]`, as if it had been the only one of the pass. */
function row(tensor: Tensor, at: number): Tensor {
  const dims = [...tensor.dims];
  const size = dims[dims.length - 1];
  const tokens = dims[dims.length - 2];
  const data = tensor.data as Float32Array;
  const blocks = data.length / (size * tokens);
  const out = new Float32Array(blocks * size);
  for (let b = 0; b < blocks; b++) {
    const from = (b * tokens + at) * size;
    out.set(data.subarray(from, from + size), b * size);
  }
  dims[dims.length - 2] = 1;
  return new (tensor.constructor as TensorClass)("float32" as never, out as never, dims);
}

/** Every length is compiled apart on the graphics card: use a few. What is added at the end is not read. */
const LENGTHS = [32, 48, 64, 96, 128, 192, 256, 448];
export function padded(tokens: readonly number[]): number[] {
  const length = LENGTHS.find((n) => n >= tokens.length) ?? tokens.length;
  return [...tokens, ...Array<number>(length - tokens.length).fill(0)];
}
