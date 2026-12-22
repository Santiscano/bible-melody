// S-018 AC12: only a salted, slow password hash is stored (ADR-0014: scrypt N=2^17, r=8, p=1).
import { describe, expect, it } from "vitest";

const load = () => import("@/server/auth/password");
const PASSWORD = "correct horse battery staple";

describe("S-018 AC12 password hashing", () => {
  it("AC12 stores a self-describing scrypt string with the decided parameters", async () => {
    const { hashPassword } = await load();
    const hash = await hashPassword(PASSWORD);
    expect(hash).toMatch(/^scrypt\$17\$8\$1\$[A-Za-z0-9+/_=-]+\$[A-Za-z0-9+/_=-]+$/);
    expect(hash).not.toContain(PASSWORD);
  });
  it("AC12 uses a fresh 16-byte salt: the same password hashes differently each time", async () => {
    const { hashPassword } = await load();
    const [a, b] = [await hashPassword(PASSWORD), await hashPassword(PASSWORD)];
    expect(a).not.toBe(b);
    const salt = (hash: string) => Buffer.from(hash.split("$")[4], "base64url");
    expect(salt(a)).toHaveLength(16);
    expect(salt(a).equals(salt(b))).toBe(false);
  });
  it("AC12 verifies the right password and refuses a wrong one", async () => {
    const { hashPassword, verifyPassword } = await load();
    const hash = await hashPassword(PASSWORD);
    expect(await verifyPassword(PASSWORD, hash)).toBe(true);
    expect(await verifyPassword(`${PASSWORD}!`, hash)).toBe(false);
    expect(await verifyPassword("", hash)).toBe(false);
  });
  it("AC12 a malformed stored hash never verifies (and does not throw)", async () => {
    const { verifyPassword } = await load();
    for (const bad of ["", "plain", "scrypt$17$8$1$x", "bcrypt$10$abc$def", "scrypt$17$8$1$$"])
      expect(await verifyPassword(PASSWORD, bad)).toBe(false);
  });
  it("AC10 exports a dummy hash that is well formed but matches no real password", async () => {
    const { DUMMY_HASH, verifyPassword } = await load();
    expect(DUMMY_HASH).toMatch(/^scrypt\$17\$8\$1\$/);
    expect(await verifyPassword(PASSWORD, DUMMY_HASH)).toBe(false);
    expect(await verifyPassword("", DUMMY_HASH)).toBe(false);
  });
});
