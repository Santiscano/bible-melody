import "server-only";
import { LearningConfig } from "@/schemas/learning";
import { appConfig } from "../db/collections";

/** Stored overrides (`app_config`, `_id: "learning"`) on top of the defaults. */
export async function getLearningConfig(): Promise<LearningConfig> {
  const stored = await (await appConfig()).findOne({ _id: "learning" });
  return LearningConfig.parse(stored?.value ?? {});
}
