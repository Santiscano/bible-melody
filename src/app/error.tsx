"use client";
import { es } from "@/i18n/es";

export default function ErrorPage({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <div role="alert" className="mx-auto max-w-xl px-6 py-20">
      <h1 className="font-reading text-3xl font-semibold">{es.errors.title}</h1>
      <p className="mt-4 text-olive">{es.errors.body}</p>
      <button onClick={retry} className="mt-6 min-h-12 rounded-full bg-ink px-6 text-paper">
        {es.errors.retry}
      </button>
    </div>
  );
}
