import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next, Literata } from "next/font/google";
import { es } from "@/i18n/es";
import "./globals.css";

const literata = Literata({ variable: "--font-literata", subsets: ["latin"] });
const atkinson = Atkinson_Hyperlegible_Next({ variable: "--font-atkinson", subsets: ["latin"] });

export const metadata: Metadata = { title: es.app.name, description: es.app.description };

/** Holds no learner data: the menu (books, songs) loads in the `(app)` layout, after the session check. */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${literata.variable} ${atkinson.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
