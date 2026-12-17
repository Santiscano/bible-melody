import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next, Literata } from "next/font/google";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { MobileMenu, SidebarNav } from "@/components/nav/Sidebar";
import { es } from "@/i18n/es";
import { listBooks } from "@/server/services/content";
import "./globals.css";

const literata = Literata({ variable: "--font-literata", subsets: ["latin"] });
const atkinson = Atkinson_Hyperlegible_Next({ variable: "--font-atkinson", subsets: ["latin"] });

export const metadata: Metadata = { title: es.app.name, description: es.app.description };

async function Menu({ as: View }: { as: typeof SidebarNav | typeof MobileMenu }) {
  await connection();
  const books = await listBooks().catch((error: unknown) => {
    console.error("The menu could not load the books", error);
    return null;
  });
  return <View books={books} />;
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${literata.variable} ${atkinson.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans lg:flex-row">
        <header className="flex items-center gap-1 border-b border-ink/15 px-2 py-1 lg:hidden">
          <Suspense fallback={<div className="size-11" />}>
            <Menu as={MobileMenu} />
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
            <Menu as={SidebarNav} />
          </Suspense>
        </aside>
        <main className="flex min-w-0 flex-1 flex-col">{children}</main>
      </body>
    </html>
  );
}
