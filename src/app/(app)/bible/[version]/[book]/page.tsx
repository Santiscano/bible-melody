import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { es } from "@/i18n/es";
import { requirePageUser } from "@/server/auth/session";
import { listBooks } from "@/server/services/content";

export default async function BookPage({ params }: PageProps<"/bible/[version]/[book]">) {
  await connection();
  await requirePageUser();
  const { version, book: code } = await params;
  const book = (await listBooks()).find(({ href }) => href === `/bible/${version}/${code}`);
  if (!book) notFound();
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-8 pb-20 sm:px-8 sm:pt-12">
      <h1 className="font-reading text-4xl font-semibold sm:text-5xl">{book.title}</h1>
      <p className="mt-2 text-olive">{es.book.choose}</p>
      <ul className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-3">
        {book.chapters.map(({ n, title, href }) => (
          <li key={href}>
            <Link
              href={href}
              aria-label={title}
              className="flex aspect-square items-center justify-center rounded-2xl bg-mist font-reading text-2xl tabular-nums hover:bg-lamp hover:text-night"
            >
              {n}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
