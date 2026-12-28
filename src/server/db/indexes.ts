import "server-only";
import { isDeepStrictEqual } from "node:util";
import { getDb } from "./client";
import { cards, loginAttempts, reviewLogs, sessions, songs, users } from "./collections";

/** AC1: MongoDB itself refuses a role outside the enum, so even a raw insert cannot bypass it. */
const USERS_VALIDATOR = {
  $jsonSchema: {
    bsonType: "object",
    required: ["email", "passwordHash", "role", "createdAt"],
    properties: {
      email: { bsonType: "string" },
      passwordHash: { bsonType: "string" },
      role: { enum: ["admin", "user"] },
      createdAt: { bsonType: "date" },
    },
  },
};

/** Creates `users` with its validator, or updates the validator of the existing collection. */
async function ensureUsersValidator(): Promise<void> {
  const db = await getDb();
  const [existing] = await db.listCollections({ name: "users" }).toArray();
  if (!existing) {
    await db.createCollection("users", { validator: USERS_VALIDATOR });
    return;
  }
  // collMod needs dbAdmin, which an Atlas "read and write" user lacks: only call it for a change.
  const current = (existing as { options?: { validator?: unknown } }).options?.validator;
  if (!isDeepStrictEqual(current, USERS_VALIDATOR))
    await db.command({ collMod: "users", validator: USERS_VALIDATOR });
}

/** Indexes of ADR-0008. Creating an index that already exists does nothing. */
export async function ensureIndexes(): Promise<string[]> {
  await ensureUsersValidator();
  return [
    ...(await (
      await cards()
    ).createIndexes([
      { key: { userId: 1, "srs.dueAt": 1 } },
      { key: { userId: 1, "sourceRef.chapterId": 1, "sourceRef.verseRef": 1 }, unique: true },
    ])),
    ...(await (
      await reviewLogs()
    ).createIndexes([
      { key: { cardId: 1, reviewedAt: -1 } },
      { key: { userId: 1, reviewedAt: -1 } },
    ])),
    ...(await (
      await songs()
    ).createIndexes([
      { key: { youtubeVideoId: 1 }, unique: true },
      // listSongs sorts by title with this collation
      { key: { title: 1 }, collation: { locale: "en" } },
    ])),
    ...(await (
      await users()
    ).createIndexes([
      // S-018 AC1: unique and case-insensitive; every email query passes the same collation
      { key: { email: 1 }, unique: true, collation: { locale: "en", strength: 2 } },
    ])),
    ...(await (
      await sessions()
    ).createIndexes([
      { key: { expiresAt: 1 }, expireAfterSeconds: 0 },
      { key: { userId: 1 } }, // revoke every session of a user
    ])),
    ...(await (
      await loginAttempts()
    ).createIndexes([{ key: { resetAt: 1 }, expireAfterSeconds: 0 }])),
  ];
}
