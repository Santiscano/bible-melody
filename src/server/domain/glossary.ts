import { z } from "zod";
import glossary from "../../../scripts/content/glossary.json";

export const Glossary = z.array(z.object({ en: z.string(), es: z.array(z.string()).min(1) }));
export type Glossary = z.infer<typeof Glossary>;

/** The owner's glossary (`scripts/content/glossary.json`), validated. Bundled with the code. */
export async function loadGlossary(): Promise<Glossary> {
  return Glossary.parse(glossary);
}
