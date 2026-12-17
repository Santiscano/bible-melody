import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next, Literata } from "next/font/google";
import Link from "next/link";
import { es } from "@/i18n/es";
import "./globals.css";

const literata = Literata({ variable: "--font-literata", subsets: ["latin"] });
const atkinson = Atkinson_Hyperlegible_Next({ variable: "--font-atkinson", subsets: ["latin"] });

export const metadata: Metadata = { title: es.app.name, description: es.app.description };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${literata.variable} ${atkinson.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <nav
          aria-label={es.nav.label}
          className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 pt-3 sm:px-6"
        >
          <Link href="/" className="flex min-h-11 items-center font-semibold">
            {es.app.name}
          </Link>
          <Link
            href="/review"
            className="flex min-h-11 items-center underline decoration-ink/30 underline-offset-4"
          >
            {es.nav.review}
          </Link>
        </nav>
        <main className="flex flex-1 flex-col">{children}</main>
      </body>
    </html>
  );
}
