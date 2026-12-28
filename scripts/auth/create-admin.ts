// First admin (S-018 AC2). Run locally; there is no registration in the app.
//   pnpm auth:create-admin --email owner@example.com            (prompts twice, echo off)
//   Get-Content pw.txt | pnpm auth:create-admin --email owner@example.com --password-stdin
//   pnpm auth:create-admin --email owner@example.com --update   (new password AND role admin)
// The password never comes from argv or the environment, and is never printed.
import { CreateAdminInputError, createAdmin } from "../../src/server/auth/create-admin";
import { closeDb } from "../../src/server/db/client";

function parseArgs(argv: string[]) {
  const args = { email: "", passwordStdin: false, update: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--email") args.email = argv[++i] ?? "";
    else if (argv[i] === "--password-stdin") args.passwordStdin = true;
    else if (argv[i] === "--update") args.update = true;
    else throw new CreateAdminInputError(`Unknown option ${argv[i]}`);
  }
  if (!args.email)
    throw new CreateAdminInputError(
      "Usage: auth:create-admin --email <email> [--password-stdin] [--update]",
    );
  return args;
}

/** One line from a pipe: everything up to the first newline. */
async function readLineFromStdin(): Promise<string> {
  if (process.stdin.isTTY)
    throw new CreateAdminInputError("--password-stdin needs a pipe: a terminal would show it.");
  let data = "";
  for await (const chunk of process.stdin) {
    data += chunk;
    if (data.includes("\n")) break;
  }
  return data.split("\n")[0].replace(/\r$/, "");
}

/** Reads a line from the terminal without echoing it. */
function promptHidden(label: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY)
      return reject(new CreateAdminInputError("No terminal: use --password-stdin."));
    stdout.write(label);
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          stdout.write("\n");
          return resolve(value);
        }
        if (char === "\u0003") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          stdout.write("\n");
          return reject(new CreateAdminInputError("Cancelled."));
        }
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.on("data", onData);
  });
}

async function readPassword(fromStdin: boolean): Promise<string> {
  if (fromStdin) return readLineFromStdin();
  const first = await promptHidden("Password: ");
  const second = await promptHidden("Repeat password: ");
  if (first !== second) throw new CreateAdminInputError("The passwords do not match.");
  return first;
}

try {
  const args = parseArgs(process.argv.slice(2));
  const password = await readPassword(args.passwordStdin);
  const { status, email } = await createAdmin({ email: args.email, password, update: args.update });
  console.log(`${status} ${email}`);
} catch (error) {
  console.error(
    error instanceof CreateAdminInputError
      ? error.message
      : `Failed: ${(error as Error)?.name ?? "Error"}`,
  );
  process.exitCode = 1;
} finally {
  await closeDb();
}
