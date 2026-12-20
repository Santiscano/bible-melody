// S-037 test doubles for the LRCLIB deadline store port
// (`LrclibDeadlineStore = { read(): Promise<number | null>; raise(untilMs: number): Promise<void> }`).
// Unit tests inject these so they never reach a real database.

export type FakeDeadlineStore = {
  read(): Promise<number | null>;
  raise(untilMs: number): Promise<void>;
  /** The stored value, for assertions. */
  value(): number | null;
  /** Every `raise` argument, in order. */
  raised(): number[];
};

/** In-memory store with the same "never earlier" rule as the real one. */
export function memoryDeadlines(initial: number | null = null): FakeDeadlineStore {
  let stored = initial;
  const raised: number[] = [];
  return {
    read: async () => stored,
    raise: async (untilMs) => {
      raised.push(untilMs);
      stored = Math.max(stored ?? 0, untilMs);
    },
    value: () => stored,
    raised: () => raised,
  };
}

/** A store whose read and/or write reject, like an offline or misconfigured database. */
export function failingDeadlines(
  fail: { read?: boolean; raise?: boolean } = { read: true, raise: true },
): FakeDeadlineStore {
  const inner = memoryDeadlines();
  return {
    read: () => (fail.read ? Promise.reject(new Error("store offline")) : inner.read()),
    raise: (untilMs) =>
      fail.raise ? Promise.reject(new Error("store offline")) : inner.raise(untilMs),
    value: inner.value,
    raised: inner.raised,
  };
}
