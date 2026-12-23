"use client";
import { useActionState, useId, useState } from "react";
import { es } from "@/i18n/es";
import type { LoginResult } from "@/schemas/auth";
import { loginAction } from "./actions";

const input =
  "mt-1 block min-h-12 w-full rounded-xl border border-ink/30 bg-paper px-3 text-base aria-[invalid=true]:border-2 aria-[invalid=true]:border-ink";

/** `next` is only a hint: the server validates it again (AC9) before redirecting. */
export function LoginForm({ next }: { next?: string }) {
  const [result, submit, pending] = useActionState<LoginResult | null, FormData>(loginAction, null);
  // The browser empties the form after an action: keep the email so only the password is retyped.
  const [email, setEmail] = useState("");
  const id = useId();
  const failed = result !== null && !result.ok;
  return (
    <form action={submit} className="mt-6 space-y-5" aria-busy={pending}>
      {next && <input type="hidden" name="next" value={next} />}
      <div>
        <label htmlFor={`${id}-email`} className="font-semibold">
          {es.login.email}
        </label>
        <input
          id={`${id}-email`}
          name="email"
          type="email"
          required
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={failed || undefined}
          aria-describedby={failed ? `${id}-error` : undefined}
          className={input}
        />
      </div>
      <div>
        <label htmlFor={`${id}-password`} className="font-semibold">
          {es.login.password}
        </label>
        <input
          id={`${id}-password`}
          name="password"
          type="password"
          required
          autoComplete="current-password"
          aria-invalid={failed || undefined}
          aria-describedby={failed ? `${id}-error` : undefined}
          className={input}
        />
      </div>
      {failed && (
        <p id={`${id}-error`} role="alert" className="font-semibold">
          {es.login[result.code]}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-lamp px-6 text-lg font-semibold text-night hover:brightness-95 disabled:opacity-60 sm:w-auto"
      >
        {es.login.submit}
      </button>
      {pending && (
        <p role="status" className="text-olive">
          {es.login.pending}
        </p>
      )}
    </form>
  );
}
