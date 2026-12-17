import { closeDb } from "../../src/server/db/client";
import { ensureIndexes } from "../../src/server/db/indexes";

console.log("Indexes:", (await ensureIndexes()).join(", "));
await closeDb();
