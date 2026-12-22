import "server-only";
import { ObjectId } from "mongodb";
import { Role, type UserDoc } from "@/schemas/auth";
import { users } from "../db/collections";

/** Every email lookup uses the collation of the unique index: case-insensitive. */
const COLLATION = { locale: "en", strength: 2 } as const;
const isDuplicate = (error: unknown) => (error as { code?: number }).code === 11000;

export type UserRecord = Pick<UserDoc, "_id" | "email" | "passwordHash" | "role">;

export async function findUserByEmail(email: string): Promise<UserRecord | null> {
  return (await users()).findOne(
    { email },
    { collation: COLLATION, projection: { email: 1, passwordHash: 1, role: 1 }, maxTimeMS: 5000 },
  );
}

/** `null` when the id is unknown or the stored role is not a valid role. */
export async function findUserRoleById(
  id: ObjectId,
): Promise<{ email: string; role: Role } | null> {
  const found = await (
    await users()
  ).findOne({ _id: id }, { projection: { email: 1, role: 1 }, maxTimeMS: 5000 });
  const role = Role.safeParse(found?.role);
  return found && role.success ? { email: found.email, role: role.data } : null;
}

/** Only the ops command and the e2e seed create users. `null` when the email is taken. */
export async function createUser(input: {
  email: string;
  passwordHash: string;
  role: Role;
  now?: Date;
}): Promise<ObjectId | null> {
  const _id = new ObjectId();
  try {
    await (
      await users()
    ).insertOne({
      _id,
      email: input.email,
      passwordHash: input.passwordHash,
      role: input.role,
      createdAt: input.now ?? new Date(),
    });
    return _id;
  } catch (error) {
    if (isDuplicate(error)) return null;
    throw error;
  }
}

export async function setPasswordAndRole(
  id: ObjectId,
  passwordHash: string,
  role: Role,
  now = new Date(),
): Promise<void> {
  await (await users()).updateOne({ _id: id }, { $set: { passwordHash, role, updatedAt: now } });
}
