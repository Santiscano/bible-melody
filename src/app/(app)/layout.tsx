import Link from "next/link";
import { Suspense } from "react";
import { MobileMenu, SidebarNav } from "@/components/nav/Sidebar";
import { es } from "@/i18n/es";
import type { Book } from "@/lib/library";
import type { SessionUser } from "@/schemas/auth";
import type { ArtistSongs } from "@/schemas/content";
import { getCurrentUser } from "@/server/auth/session";
import { listBooks } from "@/server/services/content";
import { listSongMenu } from "@/server/services/songs";

type Viewer = Promise<SessionUser | null>;

/** Loads after the page starts streaming; null without a session or if the database fails, so the menu still shows. */
const forMenu = <T,>(what: string, viewer: Viewer, load: () => Promise<T>) =>
  viewer
    .then((user) => (user ? load() : null))
    .catch((error: unknown) => {
      console.error(`The menu could not load the ${what}`, error);
      return null;
    });

/** The menu needs the viewer's role, so it waits for the (fast) session lookup, not for the books. */
async function Menu({
  viewer,
  books,
  songs,
  mobile,
}: {
  viewer: Viewer;
  books: Promise<Book[] | null>;
  songs: Promise<ArtistSongs[] | null>;
  mobile?: boolean;
}) {
  const user = await viewer;
  if (!user) return mobile ? <div className="size-11" /> : null;
  const View = mobile ? MobileMenu : SidebarNav;
  return <View books={books} songs={songs} viewer={user} />;
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  const viewer = getCurrentUser();
  const books = forMenu("books", viewer, listBooks);
  const songs = forMenu("songs", viewer, listSongMenu);
  return (
    <div className="flex min-h-full flex-1 flex-col lg:flex-row">
      <a
        href="#contenido"
        className="sr-only z-20 rounded-full bg-ink px-6 py-3 text-paper focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {es.nav.skip}
      </a>
      <header className="sticky top-0 z-10 flex items-center gap-1 border-b border-ink/15 bg-paper px-2 py-1 lg:hidden">
        <Suspense fallback={<div className="size-11" />}>
          <Menu viewer={viewer} books={books} songs={songs} mobile />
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
          <Menu viewer={viewer} books={books} songs={songs} />
        </Suspense>
      </aside>
      <main id="contenido" tabIndex={-1} className="outline-none flex min-w-0 flex-1 flex-col">
        {children}
      </main>
    </div>
  );
}
