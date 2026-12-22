// S-018 AC1: users have a unique (case-insensitive) email, a password hash and a role that is exactly
// `admin` or `user`. The database enforces it (unique collated index + $jsonSchema validator), so a
// raw insert cannot bypass it.
import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { getDb } from "@/server/db/client";
import { setupTestDb } from "../helpers/db";

setupTestDb();

const HASH = "scrypt$17$8$1$c2FsdHNhbHRzYWx0c2FsdA$aGFzaGhhc2hoYXNoaGFzaA";
const doc = (over: Record<string, unknown> = {}) => ({
  _id: new ObjectId(),
  email: "ana@example.test",
  passwordHash: HASH,
  role: "user",
  createdAt: new Date("2026-12-22T00:00:00Z"),
  ...over,
});
const users = async () => (await getDb()).collection("users");
const codeOf = async (run: () => Promise<unknown>) => {
  try {
    await run();
  } catch (error) {
    return (error as { code?: number }).code;
  }
  return undefined;
};

describe("S-018 AC1 users collection", () => {
  it("AC1 stores a user with email, hash, role and creation date", async () => {
    await (await users()).insertOne(doc() as never);
    expect(await (await users()).findOne({ email: "ana@example.test" })).toMatchObject({
      email: "ana@example.test",
      passwordHash: HASH,
      role: "user",
      createdAt: new Date("2026-12-22T00:00:00Z"),
    });
  });
  it.each(["Ana@example.test", "ANA@EXAMPLE.TEST", "aNa@Example.Test"])(
    "AC1 rejects a second user whose email differs only in letter case (%s)",
    async (other) => {
      await (await users()).insertOne(doc() as never);
      expect(
        await codeOf(async () => (await users()).insertOne(doc({ email: other }) as never)),
      ).toBe(11000);
      expect(await (await users()).countDocuments()).toBe(1);
    },
  );
  it("AC1 the unique index is collated (strength 2) so case-insensitive lookups find the user", async () => {
    await (await users()).insertOne(doc() as never);
    const found = await (
      await users()
    ).findOne({ email: "ANA@example.test" }, { collation: { locale: "en", strength: 2 } });
    expect(found?.email).toBe("ana@example.test");
    const indexes = await (await users()).indexes();
    expect(indexes).toContainEqual(
      expect.objectContaining({
        key: { email: 1 },
        unique: true,
        collation: expect.objectContaining({ locale: "en", strength: 2 }),
      }),
    );
  });
  it.each(["owner", "ADMIN", "Admin", "superuser", "", null, 1])(
    "AC1 the validator refuses role %j on a raw insert",
    async (role) => {
      expect(await codeOf(async () => (await users()).insertOne(doc({ role }) as never))).toBe(121);
      expect(await (await users()).countDocuments()).toBe(0);
    },
  );
  it("AC1 the validator refuses an update that sets a role outside the enum", async () => {
    await (await users()).insertOne(doc() as never);
    expect(
      await codeOf(async () => (await users()).updateOne({}, { $set: { role: "owner" } })),
    ).toBe(121);
    expect((await (await users()).findOne({}))?.role).toBe("user");
  });
  it.each(["email", "passwordHash", "createdAt", "role"])(
    "AC1 the validator requires %s",
    async (field) => {
      const incomplete = doc();
      delete (incomplete as Record<string, unknown>)[field];
      expect(await codeOf(async () => (await users()).insertOne(incomplete as never))).toBe(121);
    },
  );
  it("AC1 ensureIndexes can run again without error (idempotent, validator included)", async () => {
    const { ensureIndexes } = await import("@/server/db/indexes");
    await ensureIndexes();
    await ensureIndexes();
    expect(await codeOf(async () => (await users()).insertOne(doc({ role: "x" }) as never))).toBe(
      121,
    );
  });
});

describe("S-018 AC1 the Zod schemas of the auth documents", () => {
  const load = () => import("@/schemas/auth");
  it("AC1 Role is exactly admin | user", async () => {
    const { Role } = await load();
    expect(Role.parse("admin")).toBe("admin");
    expect(Role.parse("user")).toBe("user");
    for (const bad of ["owner", "Admin", "", null, undefined, 1])
      expect(Role.safeParse(bad).success).toBe(false);
  });
  it("AC1 Email is trimmed and lower-cased, and must be an email", async () => {
    const { Email } = await load();
    expect(Email.parse("  Ana@Example.TEST ")).toBe("ana@example.test");
    for (const bad of ["", "ana", "ana@", "@x.test", `${"a".repeat(250)}@x.test`])
      expect(Email.safeParse(bad).success).toBe(false);
  });
  it("AC12 Password is 15 to 128 characters (the ops-command rule)", async () => {
    const { Password } = await load();
    expect(Password.safeParse("a".repeat(14)).success).toBe(false);
    expect(Password.safeParse("a".repeat(15)).success).toBe(true);
    expect(Password.safeParse("a".repeat(128)).success).toBe(true);
    expect(Password.safeParse("a".repeat(129)).success).toBe(false);
  });
  it("AC1 UserDoc accepts a stored user and refuses a bad role or a non-scrypt hash", async () => {
    const { UserDoc } = await load();
    expect(UserDoc.safeParse(doc()).success).toBe(true);
    expect(UserDoc.safeParse(doc({ role: "owner" })).success).toBe(false);
    expect(UserDoc.safeParse(doc({ passwordHash: "plain-text-password" })).success).toBe(false);
  });
  it("AC10 LoginInput only bounds the password (no minimum: a short one is just wrong)", async () => {
    const { LoginInput } = await load();
    expect(LoginInput.safeParse({ email: "a@b.test", password: "x" }).success).toBe(true);
    expect(LoginInput.safeParse({ email: "a@b.test", password: "" }).success).toBe(false);
    expect(LoginInput.safeParse({ email: "a@b.test", password: "x".repeat(129) }).success).toBe(
      false,
    );
  });
});

describe("S-018 storage: sessions and login attempts expire by themselves", () => {
  it("AC11 AC14 sessions and login_attempts have TTL indexes on expiresAt / resetAt", async () => {
    const db = await getDb();
    expect(await db.collection("sessions").indexes()).toContainEqual(
      expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
    );
    expect(await db.collection("sessions").indexes()).toContainEqual(
      expect.objectContaining({ key: { userId: 1 } }),
    );
    expect(await db.collection("login_attempts").indexes()).toContainEqual(
      expect.objectContaining({ key: { resetAt: 1 }, expireAfterSeconds: 0 }),
    );
  });
});
