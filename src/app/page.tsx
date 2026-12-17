import Link from "next/link";
import { connection } from "next/server";
import { es } from "@/i18n/es";
import { listChapters } from "@/server/services/content";
import { getReviewSession } from "@/server/services/learning";

export default async function HomePage() {
  await connection();
  const [chapters, { cards }] = await Promise.all([listChapters(), getReviewSession(new Date())]);
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pt-14 pb-20 sm:px-6 sm:pt-24">
      <h1 className="max-w-[18ch] font-reading text-4xl leading-tight font-semibold text-balance sm:text-6xl">
        {es.home.title}
      </h1>
      <section className="mt-12 flex flex-wrap items-center gap-x-6 gap-y-3">
        <p className="text-lg">{cards.length ? es.home.due(cards.length) : es.home.nothingDue}</p>
        {cards.length > 0 && (
          <Link
            href="/review"
            className="inline-flex min-h-14 items-center rounded-full bg-lamp px-8 text-lg font-semibold text-night"
          >
            {es.home.start}
          </Link>
        )}
      </section>
      <section className="mt-16">
        <h2 className="text-lg font-semibold">{es.home.chapters}</h2>
        {chapters.length === 0 && <p className="mt-3 text-olive">{es.home.noChapters}</p>}
        <ul className="mt-3">
          {chapters.map((chapter) => (
            <li key={chapter._id}>
              <Link
                href={`/read/${chapter.versionId}/${chapter.ref}`}
                className="flex min-h-20 items-center rounded-2xl bg-mist px-6 font-reading text-2xl hover:bg-lamp hover:text-night"
              >
                {es.home.open(chapter.title)}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
