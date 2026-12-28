"use client";
import { useCallback, useEffect, useRef } from "react";

export type LogListening = (ms: number) => Promise<unknown>;

/** Short clips add up here before they are sent: one write per half minute of sound at most. */
const SEND_MS = 30_000;
/** A longer gap between two ticks means the computer slept: it was not listening. */
const MAX_GAP_MS = 120_000;

/**
 * Adds up the time sound is playing (S-017). Sends it every half minute, when the tab is hidden and
 * when the page is left. A failed send is dropped: it is a statistic, not learning data.
 */
export function useListeningTime(playing: boolean, log: LogListening | undefined) {
  const since = useRef<number | null>(null);
  const pending = useRef(0);

  const collect = useCallback(() => {
    if (since.current === null) return;
    const now = performance.now();
    pending.current += Math.min(now - since.current, MAX_GAP_MS);
    since.current = now;
  }, []);
  const send = useCallback(() => {
    const ms = Math.round(pending.current);
    if (ms < 1000) return;
    pending.current = 0;
    log?.(ms).catch(() => undefined);
  }, [log]);

  useEffect(() => {
    if (!playing) return;
    since.current = performance.now();
    const timer = setInterval(() => {
      collect();
      send();
    }, SEND_MS);
    return () => {
      clearInterval(timer);
      collect();
      since.current = null;
      if (pending.current >= SEND_MS) send();
    };
  }, [collect, playing, send]);

  useEffect(() => {
    const flush = () => {
      collect();
      send();
    };
    const onHide = () => document.hidden && flush();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, [collect, send]);
}
