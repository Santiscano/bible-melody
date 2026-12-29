import { z } from "zod";
import type { SourceVerse } from "./bsb";

/** Verses that the narrator reads with other words, by reference (ADR-0017). */
export const RecordedText = z.record(
  z.string(),
  z.object({
    published: z.string().min(1),
    recorded: z.string().min(1),
    source: z.string().min(1),
  }),
);

/** The verses with the words of the recording, so that the learner reads what is heard. */
export function asRecorded(
  verses: readonly SourceVerse[],
  readings: z.infer<typeof RecordedText>,
): SourceVerse[] {
  return verses.map((v) => {
    const reading = readings[v.ref];
    if (!reading) return v;
    if (reading.published !== v.textEn)
      throw new Error(`${v.ref}: the published text changed. Compare it with the recording again.`);
    return { ...v, textEn: reading.recorded };
  });
}
