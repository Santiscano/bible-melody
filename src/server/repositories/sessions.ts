import "server-only";
import type { ObjectId } from "mongodb";
import type { SessionDoc } from "@/schemas/auth";
import { sessions } from "../db/collections";

export async function insertSession(doc: SessionDoc): Promise<void> {
  await (await sessions()).insertOne(doc);
}

export async function findSession(
  id: string,
): Promise<Pick<SessionDoc, "userId" | "expiresAt"> | null> {
  return (await sessions()).findOne(
    { _id: id },
    { projection: { userId: 1, expiresAt: 1 }, maxTimeMS: 5000 },
  );
}

export async function deleteSession(id: string): Promise<void> {
  await (await sessions()).deleteOne({ _id: id });
}

/** Revokes every session of a user (the ops command with `--update`). */
export async function deleteSessionsOfUser(userId: ObjectId): Promise<void> {
  await (await sessions()).deleteMany({ userId });
}
