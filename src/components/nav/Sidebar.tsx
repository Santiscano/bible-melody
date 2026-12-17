"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/player/icons";
import { es } from "@/i18n/es";
import type { Book } from "@/lib/library";

/** `books` is null when they could not be loaded. */
type Props = { books: Book[] | null };

const row =
  "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-mist aria-[current=page]:bg-ink aria-[current=page]:font-semibold aria-[current=page]:text-paper";

function Section({
  icon,
  title,
  children,
}: {
  icon: "bible" | "songs";
  title: string;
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

export function SidebarNav({ books }: Props) {
  const pathname = usePathname();
  const current = (href: string) => (pathname === href ? "page" : undefined);
  const note = "px-3 py-2 text-sm text-olive";
  return (
    <nav aria-label={es.nav.label}>
      <ul className="space-y-1">
        <li>
          <Link href="/" className={row} aria-current={current("/")}>
            <Icon name="home" />
            {es.nav.home}
          </Link>
        </li>
        <li>
          <Link href="/review" className={row} aria-current={current("/review")}>
            <Icon name="review" />
            {es.nav.review}
          </Link>
        </li>
        <Section icon="bible" title={es.nav.bible}>
          {!books?.length && <p className={note}>{books ? es.nav.noBooks : es.nav.booksFailed}</p>}
          <ul>
            {books?.map((book) => (
              <li key={book.href}>
                <Link href={book.href} className={row} aria-current={current(book.href)}>
                  {book.title}
                </Link>
                {book.chapters.some(({ href }) => href === pathname) && (
                  <ul className="grid grid-cols-4 gap-1 py-1">
                    {book.chapters.map(({ n, title, href }) => (
                      <li key={href}>
                        <Link
                          href={href}
                          aria-label={title}
                          aria-current={current(href)}
                          className="flex min-h-11 items-center justify-center rounded-lg text-sm tabular-nums hover:bg-mist aria-[current=page]:bg-lamp aria-[current=page]:font-semibold aria-[current=page]:text-night"
                        >
                          {n}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </Section>
        <Section icon="songs" title={es.nav.songs}>
          <p className={note}>{es.nav.noSongs}</p>
        </Section>
      </ul>
    </nav>
  );
}

export function MobileMenu({ books }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();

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
          <SidebarNav books={books} />
        </div>
      </dialog>
    </>
  );
}
