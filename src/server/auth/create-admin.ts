import "server-only";
import { Email, Password } from "@/schemas/auth";
import { deleteSessionsOfUser } from "../repositories/sessions";
import { createUser, findUserByEmail, setPasswordAndRole } from "../repositories/users";
import { hashPassword } from "./password";

export type CreateAdminStatus = "created" | "unchanged" | "updated";
export class CreateAdminInputError extends Error {}

/**
 * The first-admin ops command (AC2), called only by `scripts/auth/create-admin.ts`. An existing
 * email is left untouched unless `update` is set; then the password is replaced, the role becomes
 * `admin` and every session of that user is revoked. No page or action can reach this.
 */
export async function createAdmin(input: {
  email: string;
  password: string;
  update?: boolean;
}): Promise<{ status: CreateAdminStatus; email: string }> {
  const email = Email.safeParse(input.email);
  if (!email.success) throw new CreateAdminInputError("The email is not valid.");
  if (!Password.safeParse(input.password).success)
    throw new CreateAdminInputError("The password must have 15 to 128 characters.");

  const existing = await findUserByEmail(email.data);
  if (existing && !input.update) return { status: "unchanged", email: email.data };

  const passwordHash = await hashPassword(input.password);
  if (existing) {
    await setPasswordAndRole(existing._id, passwordHash, "admin");
    await deleteSessionsOfUser(existing._id);
    return { status: "updated", email: email.data };
  }
  const id = await createUser({ email: email.data, passwordHash, role: "admin" });
  return { status: id ? "created" : "unchanged", email: email.data };
}
