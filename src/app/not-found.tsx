import Link from "next/link";
import { es } from "@/i18n/es";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-6 py-20">
      <h1 className="font-reading text-3xl font-semibold">{es.errors.notFound}</h1>
      <Link
        href="/"
        className="mt-6 inline-flex min-h-12 items-center rounded-full bg-ink px-6 text-paper"
      >
        {es.review.goRead}
      </Link>
    </div>
  );
}
