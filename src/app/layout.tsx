import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next, Literata } from "next/font/google";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { MobileMenu, SidebarNav } from "@/components/nav/Sidebar";
import { es } from "@/i18n/es";
import { listBooks } from "@/server/services/content";
import { listSongLinks } from "@/server/services/songs";
import "./globals.css";

const literata = Literata({ variable: "--font-literata", subsets: ["latin"] });
const atkinson = Atkinson_Hyperlegible_Next({ variable: "--font-atkinson", subsets: ["latin"] });

export const metadata: Metadata = { title: es.app.name, description: es.app.description };

/** Loads after the page starts streaming; null if the database fails, so the menu still shows. */
const forMenu = <T,>(what: string, load: () => Promise<T>) =>
  connection().then(() =>
    load().catch((error: unknown) => {
      console.error(`The menu could not load the ${what}`, error);
      return null;
    }),
  );

export default function RootLayout({ children }: LayoutProps<"/">) {
  const books = forMenu("books", listBooks);
  const songs = forMenu("songs", listSongLinks);
  return (
    <html lang="es" className={`${literata.variable} ${atkinson.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans lg:flex-row">
        <a
          href="#contenido"
          className="sr-only z-20 rounded-full bg-ink px-6 py-3 text-paper focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          {es.nav.skip}
        </a>
        <header className="sticky top-0 z-10 flex items-center gap-1 border-b border-ink/15 bg-paper px-2 py-1 lg:hidden">
          <Suspense fallback={<div className="size-11" />}>
            <MobileMenu books={books} songs={songs} />
          </Suspense>
          <Link href="/" className="flex min-h-11 items-center px-1 text-lg font-semibold">
            {es.app.name}
          </Link>
        </header>
        {/* The player bar starts where this column ends: see lg:left-64 in Reader. */}
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 overflow-y-auto border-r border-ink/15 p-3 lg:block">
          <Link href="/" className="mb-3 flex min-h-11 items-center px-3 text-lg font-semibold">
            {es.app.name}
          </Link>
          <Suspense>
            <SidebarNav books={books} songs={songs} />
          </Suspense>
        </aside>
        <main id="contenido" tabIndex={-1} className="outline-none flex min-w-0 flex-1 flex-col">
          {children}
        </main>
      </body>
    </html>
  );
}
