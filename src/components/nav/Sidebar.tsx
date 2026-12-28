"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, use, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { logoutAction } from "@/app/login/actions";
import { Icon } from "@/components/player/icons";
import { es } from "@/i18n/es";
import { groupByTestament, type Book } from "@/lib/library";
import type { SessionUser } from "@/schemas/auth";
import type { ArtistSongs } from "@/schemas/content";

/** Promises, so the rest of the menu does not wait for the database. Null: could not be loaded. */
type Props = {
  books: Promise<Book[] | null>;
  songs: Promise<ArtistSongs[] | null>;
  /** Who is signed in: only admins get "Agregar canción", and "Cerrar sesión" needs a session. */
  viewer?: SessionUser;
};

const row =
  "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-mist aria-[current=page]:bg-ink aria-[current=page]:font-semibold aria-[current=page]:text-paper aria-[current=true]:font-semibold";
const note = "px-3 py-2 text-sm text-olive";

const currentPage = (pathname: string, href: string) => (pathname === href ? "page" : undefined);

function Section({
  icon,
  title,
  active = false,
  children,
}: {
  icon: "bible" | "songs";
  title: string;
  /** The current page is inside: shown on the title while the submenu is closed. */
  active?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const id = useId();
  return (
    <li>
      <button
        type="button"
        className={row}
        aria-expanded={open}
        aria-current={active && !open ? "true" : undefined}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <Icon name={icon} />
        <span className="flex-1">{title}</span>
        <span className={open ? "rotate-180" : ""}>
          <Icon name="chevron" />
        </span>
      </button>
      <div id={id} className="mt-1 ml-6 border-l border-ink/15 pl-2">
        {open && children}
      </div>
    </li>
  );
}

function BookList({ books: loading, pathname }: { books: Props["books"]; pathname: string }) {
  const books = use(loading);
  if (!books?.length) return <p className={note}>{books ? es.nav.noBooks : es.nav.booksFailed}</p>;
  return (
    <ul>
      {groupByTestament(books).map((group) => (
        <Group
          key={group.testament}
          title={es.nav.testament[group.testament]}
          pathname={pathname}
          holdsCurrent={group.books.some(
            (book) => isReading(book, pathname) || book.href === pathname,
          )}
          startsOpen
        >
          {group.books.map((book) => (
            <BookItem key={book.href} book={book} pathname={pathname} />
          ))}
        </Group>
      ))}
    </ul>
  );
}

const isReading = (book: Book, pathname: string) =>
  book.chapters.some(({ href }) => href === pathname);

function BookItem({ book, pathname }: { book: Book; pathname: string }) {
  const reading = isReading(book, pathname);
  return (
    <li>
      <Link
        href={book.href}
        className={row}
        aria-current={reading ? "true" : currentPage(pathname, book.href)}
      >
        {book.title}
      </Link>
      {reading && (
        <ul className="grid grid-cols-4 gap-1 py-1">
          {book.chapters.map(({ n, title, href }) => (
            <li key={href}>
              <Link
                href={href}
                aria-label={title}
                aria-current={currentPage(pathname, href)}
                className="flex min-h-11 items-center justify-center rounded-lg text-sm tabular-nums hover:bg-mist aria-[current=page]:bg-lamp aria-[current=page]:font-semibold aria-[current=page]:text-night"
              >
                {n}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** A group inside a submenu: a testament or an artist. */
function Group({
  title,
  pathname,
  holdsCurrent,
  startsOpen = holdsCurrent,
  children,
}: {
  title: string;
  pathname: string;
  holdsCurrent: boolean;
  startsOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(startsOpen);
  const [seenPath, setSeenPath] = useState(pathname);
  const id = useId();
  // Navigating (also without a reload) to a page of this group opens it; closing stays the learner's choice.
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    if (holdsCurrent && !open) setOpen(true);
  }
  return (
    <li>
      <button
        type="button"
        className={row}
        aria-expanded={open}
        aria-controls={id}
        aria-current={holdsCurrent ? "true" : undefined}
        onClick={() => setOpen(!open)}
      >
        <span className="flex-1">{title}</span>
        <span className={open ? "rotate-180" : ""}>
          <Icon name="chevron" />
        </span>
      </button>
      <ul id={id} hidden={!open} className="ml-3 border-l border-ink/15 pl-2">
        {open && children}
      </ul>
    </li>
  );
}

function SongList({ songs: loading, pathname }: { songs: Props["songs"]; pathname: string }) {
  const groups = use(loading);
  if (!groups?.length)
    return <p className={note}>{groups ? es.nav.noSongs : es.nav.songsFailed}</p>;
  return (
    <ul>
      {groups.map((group) => (
        <Group
          key={group.key}
          title={group.name ?? es.nav.otherArtists}
          pathname={pathname}
          holdsCurrent={group.songs.some(({ href }) => href === pathname)}
        >
          {group.songs.map((song) => (
            <li key={song.href}>
              <Link
                href={song.href}
                className={row}
                aria-current={currentPage(pathname, song.href)}
              >
                {song.title}
              </Link>
            </li>
          ))}
        </Group>
      ))}
    </ul>
  );
}

export function SidebarNav({ books, songs, viewer }: Props) {
  const pathname = usePathname();
  return (
    <nav aria-label={es.nav.label}>
      <ul className="space-y-1">
        <li>
          <Link href="/" className={row} aria-current={currentPage(pathname, "/")}>
            <Icon name="home" />
            {es.nav.home}
          </Link>
        </li>
        <li>
          <Link href="/review" className={row} aria-current={currentPage(pathname, "/review")}>
            <Icon name="review" />
            {es.nav.review}
          </Link>
        </li>
        <li>
          <Link href="/listen" className={row} aria-current={currentPage(pathname, "/listen")}>
            <Icon name="play" />
            {es.nav.listen}
          </Link>
        </li>
        <li>
          <Link href="/progress" className={row} aria-current={currentPage(pathname, "/progress")}>
            <Icon name="progress" />
            {es.nav.progress}
          </Link>
        </li>
        <Section icon="bible" title={es.nav.bible} active={/^\/(bible|read)\//.test(pathname)}>
          <Suspense fallback={<p className={note}>{es.loading}</p>}>
            <BookList books={books} pathname={pathname} />
          </Suspense>
        </Section>
        <Section icon="songs" title={es.nav.songs} active={pathname.startsWith("/songs/")}>
          <Suspense fallback={<p className={note}>{es.loading}</p>}>
            <SongList songs={songs} pathname={pathname} />
          </Suspense>
          {viewer?.role === "admin" && (
            <Link
              href="/songs/new"
              className={row}
              aria-current={currentPage(pathname, "/songs/new")}
            >
              {es.nav.addSong}
            </Link>
          )}
        </Section>
      </ul>
      {viewer && (
        <form action={logoutAction} className="mt-4 border-t border-ink/15 pt-3">
          <p className="truncate px-3 pb-1 text-sm text-olive">{viewer.email}</p>
          <button type="submit" className={row}>
            {es.nav.logout}
          </button>
        </form>
      )}
    </nav>
  );
}

export function MobileMenu({ books, songs, viewer }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();
  const pathname = usePathname();

  // Also covers the browser's back button, which changes the page without touching the menu.
  useEffect(close, [pathname]);

  // On a wide screen the sidebar takes over: an open modal menu would leave the page blocked.
  useEffect(() => {
    const wide = window.matchMedia?.("(min-width: 64rem)");
    const onChange = () => wide.matches && close();
    wide?.addEventListener("change", onChange);
    return () => wide?.removeEventListener("change", onChange);
  }, []);

  const button = "flex size-11 items-center justify-center rounded-full hover:bg-mist";
  return (
    <>
      <button
        type="button"
        className={button}
        aria-label={es.nav.open}
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <Icon name="menu" />
      </button>
      <dialog
        ref={dialog}
        aria-label={es.nav.menu}
        className="m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-paper p-0 text-ink backdrop:bg-night/60"
        onClick={(event) => {
          const target = event.target as Element;
          if (target === dialog.current || target.closest("a")) close();
        }}
      >
        <div className="min-h-full p-3">
          <div className="mb-3 flex items-center justify-between pl-3">
            <span className="text-lg font-semibold">{es.app.name}</span>
            <button type="button" className={button} aria-label={es.nav.close} onClick={close}>
              <Icon name="close" />
            </button>
          </div>
          <SidebarNav books={books} songs={songs} viewer={viewer} />
        </div>
      </dialog>
    </>
  );
}
