import { Suspense } from "react";
import { es } from "@/i18n/es";
import { LoginForm } from "./LoginForm";

/** The only page reachable without a session. It loads no books, songs or cards (AC4). */
type Props = { searchParams: Promise<{ next?: string | string[] }> };

async function LoginContent({ searchParams }: Props) {
  const { next } = await searchParams;
  return <LoginForm next={typeof next === "string" ? next : undefined} />;
}

export default function LoginPage({ searchParams }: Props) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
      <p className="text-lg font-semibold text-olive">{es.app.name}</p>
      <h1 className="mt-2 font-reading text-3xl font-semibold sm:text-4xl">{es.login.title}</h1>
      <p className="mt-2 text-olive">{es.login.intro}</p>
      <Suspense
        fallback={
          <p role="status" className="mt-6 text-olive">
            {es.loading}
          </p>
        }
      >
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
