import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { closeDb, getDb } from "@/server/db/client";
import { ensureIndexes } from "@/server/db/indexes";

/** Fresh in-memory database for the test file, emptied before each test. */
export function setupTestDb() {
  let server: MongoMemoryServer;
  beforeAll(async () => {
    server = await MongoMemoryServer.create();
    process.env.MONGODB_URI = server.getUri();
    process.env.MONGODB_DB = "test";
    await ensureIndexes();
  });
  beforeEach(async () => {
    const db = await getDb();
    for (const c of await db.collections()) await c.deleteMany({});
  });
  afterAll(async () => {
    await closeDb();
    await server.stop();
  });
}
