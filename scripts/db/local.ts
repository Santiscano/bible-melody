// Local MongoDB for development. Data persists in .data/mongo. Stop with Ctrl+C.
import { mkdir } from "node:fs/promises";
import { MongoMemoryServer } from "mongodb-memory-server";

const dbPath = ".data/mongo";
await mkdir(dbPath, { recursive: true });
const server = await MongoMemoryServer.create({
  instance: { port: 27017, ip: "127.0.0.1", dbPath, storageEngine: "wiredTiger" },
});
if (server.instanceInfo?.port !== 27017) {
  await server.stop({ doCleanup: false });
  throw new Error("Port 27017 is in use. Is another database already running?");
}
console.log(`MongoDB ready at ${server.getUri()} (data in ${dbPath}). Press Ctrl+C to stop.`);

let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    if (stopping) return;
    stopping = true;
    await server.stop({ doCleanup: false });
    process.exit(0);
  });
}
setInterval(() => {}, 2 ** 30);
