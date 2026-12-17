import "server-only";
import { MongoClient, type Db } from "mongodb";

// Kept on globalThis so hot reload in development reuses the same connection pool.
const cache = globalThis as typeof globalThis & { __mongoClient?: Promise<MongoClient> };

function required(name: "MONGODB_URI" | "MONGODB_DB"): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

export async function getDb(): Promise<Db> {
  const uri = required("MONGODB_URI");
  const name = required("MONGODB_DB");
  cache.__mongoClient ??= new MongoClient(uri, { serverSelectionTimeoutMS: 5000 })
    .connect()
    .catch((error: unknown) => {
      cache.__mongoClient = undefined; // allow a retry once the database is up
      throw error;
    });
  return (await cache.__mongoClient).db(name);
}

export async function closeDb(): Promise<void> {
  const client = cache.__mongoClient;
  cache.__mongoClient = undefined;
  await (await client)?.close();
}
