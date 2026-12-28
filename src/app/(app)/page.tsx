import Link from "next/link";
import { connection } from "next/server";
import { es } from "@/i18n/es";
import { groupByTestament } from "@/lib/library";
import { requirePageUser } from "@/server/auth/session";
import { listBooks } from "@/server/services/content";
import { getReviewSession } from "@/server/services/learning";
import { listSongLinks } from "@/server/services/songs";

export default async function HomePage() {
  await connection();
  await requirePageUser();
  const [books, songs, { cards }] = await Promise.all([
    listBooks(),
    listSongLinks(),
    getReviewSession(new Date()),
  ]);
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-8 pb-20 sm:px-8 sm:pt-12">
      <h1 className="max-w-[24ch] font-reading text-3xl leading-tight font-semibold text-balance sm:text-4xl">
        {es.home.title}
      </h1>
      <section className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-ink/15 p-6">
        <p className="text-lg">{cards.length ? es.home.due(cards.length) : es.home.nothingDue}</p>
        {cards.length > 0 && (
          <Link
            href="/review"
            className="inline-flex min-h-12 items-center rounded-full bg-lamp px-6 text-lg font-semibold text-night"
          >
            {es.home.start}
          </Link>
        )}
      </section>
      <section className="mt-10">
        <h2 className="text-lg font-semibold">{es.nav.bible}</h2>
        {books.length === 0 && <p className="mt-3 text-olive">{es.home.noChapters}</p>}
        {groupByTestament(books).map((group) => (
          <section key={group.testament} className="mt-5">
            <h3 className="text-olive">{es.nav.testament[group.testament]}</h3>
            <ul className="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {group.books.map((book) => (
                <li key={book.href}>
                  <Link
                    href={book.href}
                    className="flex min-h-24 flex-col justify-center rounded-2xl bg-mist px-6 hover:bg-lamp hover:text-night"
                  >
                    <span className="font-reading text-2xl">{book.title}</span>
                    <span>{es.book.chapters(book.chapters.length)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </section>
      <section className="mt-10">
        <h2 className="text-lg font-semibold">{es.nav.songs}</h2>
        {songs.length === 0 && <p className="mt-3 text-olive">{es.nav.noSongs}</p>}
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {songs.map((song) => (
            <li key={song.href}>
              <Link
                href={song.href}
                className="flex min-h-24 items-center rounded-2xl bg-mist px-6 font-reading text-2xl hover:bg-lamp hover:text-night"
              >
                {song.title}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
