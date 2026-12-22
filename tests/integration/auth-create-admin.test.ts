// S-018 AC2 AC12: the first admin is created by a LOCAL ops command, never from the UI.
// The command is run for real (`tsx --conditions=react-server scripts/auth/create-admin.ts`) against the
// in-memory database, with the password on stdin (`--password-stdin`), as ADR-0014 / the Plan decided.
// Passwords here are INVENTED.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { getDb } from "@/server/db/client";
import { setupTestDb } from "../helpers/db";
import { jar, newToken, resetJar, seedUser, sha256 } from "../helpers/auth";

vi.mock("next/headers", async () => (await import("../helpers/auth")).nextHeadersMock);
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (await import("../helpers/auth")).redirectMock,
}));

setupTestDb();

const TSX = "node_modules/tsx/dist/cli.mjs";
const SCRIPT = "scripts/auth/create-admin.ts";
const PASSWORD = "a long invented passphrase";
const SECOND = "another invented passphrase!";
const T = 120_000;

type Run = { code: number | null; stdout: string; stderr: string };
/** Runs the command like the owner does: Node, no shell, password on stdin, env from the test DB. */
function run(args: string[], stdin: string): Promise<Run> {
  if (!existsSync(SCRIPT)) return Promise.reject(new Error(`${SCRIPT} does not exist yet`));
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [TSX, "--conditions=react-server", SCRIPT, ...args], {
      env: { ...process.env, NODE_ENV: "test" },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(`${stdin}\n`);
  });
}
const create = (email: string, password: string, ...flags: string[]) =>
  run(["--email", email, "--password-stdin", ...flags], password);
const users = async () => (await getDb()).collection("users");

describe("S-018 AC2 the create-admin ops command", () => {
  it(
    "AC2 creates one admin, prints `created` with the email, and the admin can verify its password",
    async () => {
      const res = await create("Owner@Example.test", PASSWORD);
      expect(res.code).toBe(0);
      expect(res.stdout).toMatch(/created/);
      expect(res.stdout).toContain("owner@example.test");
      const all = await (await users()).find({}).toArray();
      expect(all).toHaveLength(1);
      expect(all[0]).toMatchObject({ email: "owner@example.test", role: "admin" });
      expect(all[0].createdAt).toBeInstanceOf(Date);
      const { verifyPassword } = await import("@/server/auth/password");
      expect(await verifyPassword(PASSWORD, all[0].passwordHash)).toBe(true);
    },
    T,
  );

  it(
    "AC2 the created admin can sign in through the login action",
    async () => {
      await create("owner@example.test", PASSWORD);
      resetJar();
      const { loginAction } = await import("@/app/login/actions");
      const data = new FormData();
      data.set("email", "owner@example.test");
      data.set("password", PASSWORD);
      let redirectTo: string | undefined;
      try {
        await loginAction(null as never, data);
      } catch (error) {
        redirectTo = (error as { redirectTo?: string }).redirectTo;
      }
      expect(redirectTo).toBe("/");
      expect(jar.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    },
    T,
  );

  it(
    "AC2 running it again with an existing email (any case) creates nothing and changes nothing",
    async () => {
      await create("owner@example.test", PASSWORD);
      const first = await (await users()).findOne({});
      const again = await create("OWNER@example.test", SECOND);
      expect(again.code).toBe(0);
      expect(again.stdout).toMatch(/unchanged/);
      expect(await (await users()).countDocuments()).toBe(1);
      const after = await (await users()).findOne({});
      expect(after?.passwordHash).toBe(first?.passwordHash);
      expect(after?.role).toBe(first?.role);
    },
    T,
  );

  it(
    "AC2 an existing `user` is NOT promoted without the explicit flag",
    async () => {
      const ana = await seedUser("user", { email: "ana@example.test" });
      const res = await create("ana@example.test", PASSWORD);
      expect(res.code).toBe(0);
      expect(res.stdout).toMatch(/unchanged/);
      expect(await (await users()).findOne({ _id: ana._id })).toMatchObject({
        role: "user",
        passwordHash: ana.passwordHash,
      });
    },
    T,
  );

  it(
    "AC2 --update sets the new password AND role admin, and deletes that user's sessions",
    async () => {
      const ana = await seedUser("user", { email: "ana@example.test" });
      const other = await seedUser("user", { email: "bea@example.test" });
      const sessions = (await getDb()).collection("sessions");
      const expiresAt = new Date(Date.now() + 86_400_000);
      for (const [owner, token] of [
        [ana, newToken()],
        [ana, newToken()],
        [other, newToken()],
      ] as const)
        await sessions.insertOne({
          _id: sha256(token),
          userId: owner._id,
          createdAt: new Date(),
          expiresAt,
        } as never);
      const res = await create("ana@example.test", PASSWORD, "--update");
      expect(res.code).toBe(0);
      expect(res.stdout).toMatch(/updated/);
      const after = await (await users()).findOne({ _id: ana._id });
      expect(after?.role).toBe("admin");
      const { verifyPassword } = await import("@/server/auth/password");
      expect(await verifyPassword(PASSWORD, after?.passwordHash)).toBe(true);
      expect(await sessions.countDocuments({ userId: ana._id })).toBe(0);
      expect(await sessions.countDocuments({ userId: other._id })).toBe(1);
      expect(await (await users()).findOne({ _id: other._id })).toMatchObject({ role: "user" });
    },
    T,
  );

  it("AC2 there is no way to create an admin from the app: no src/app file can create a user", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else files.push(path);
      }
    };
    walk("src/app");
    for (const file of files.filter((f) => /\.(ts|tsx)$/.test(f))) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/createUser|createAdmin|repositories\/users/);
      expect(text, file).not.toMatch(/insert(One|Many)\([^)]*role/s);
    }
    expect(files.filter((f) => /(register|signup|sign-up)/i.test(f))).toEqual([]);
    const login = readFileSync("src/app/login/actions.ts", "utf8");
    expect(login).not.toMatch(/\.collection\(["']users["']\)\.insert/);
  });
});

describe("S-018 AC12 the command never shows the password and enforces the length", () => {
  it.each([
    ["14 characters", "x".repeat(14)],
    ["129 characters", "y".repeat(129)],
    ["empty", ""],
  ])(
    "AC12 refuses %s: non-zero exit, no user, the password is not echoed",
    async (_name, password) => {
      const res = await create("owner@example.test", password);
      expect(res.code).not.toBe(0);
      expect(await (await users()).countDocuments()).toBe(0);
      if (password) {
        expect(res.stdout).not.toContain(password);
        expect(res.stderr).not.toContain(password);
      }
    },
    T,
  );
  it(
    "AC12 accepts exactly 15 and exactly 128 characters",
    async () => {
      expect((await create("a@example.test", "p".repeat(15))).code).toBe(0);
      expect((await create("b@example.test", "q".repeat(128))).code).toBe(0);
      expect(await (await users()).countDocuments()).toBe(2);
    },
    T,
  );
  it(
    "AC12 output on success, on `unchanged` and on error never contains the password",
    async () => {
      const outputs = [
        await create("owner@example.test", PASSWORD),
        await create("owner@example.test", SECOND),
        await create("not-an-email", PASSWORD),
      ];
      for (const out of outputs)
        for (const secret of [PASSWORD, SECOND]) {
          expect(out.stdout).not.toContain(secret);
          expect(out.stderr).not.toContain(secret);
        }
      expect(outputs[2].code).not.toBe(0);
    },
    T,
  );
  it(
    "AC12 the stored hash is scrypt and holds no plain text; the script takes no password from argv or env",
    async () => {
      await create("owner@example.test", PASSWORD);
      expect(JSON.stringify(await (await users()).find({}).toArray())).not.toContain(PASSWORD);
      const text = readFileSync(SCRIPT, "utf8");
      expect(text).not.toMatch(/process\.env\.\w*PASS/i);
      expect(text).not.toMatch(/--password(?!-stdin)\b/);
    },
    T,
  );
  it("AC12 package.json exposes it as `auth:create-admin`", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(Object.keys(pkg.scripts)).toContain("auth:create-admin");
    expect(pkg.scripts["auth:create-admin"]).toContain("scripts/auth/create-admin.ts");
    expect(pkg.scripts["auth:create-admin"]).toContain("--conditions=react-server");
  });
});
