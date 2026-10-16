import type { Metadata } from "next";
import { Inter } from "next/font/google";
import type { ReactNode } from "react";
import { LocaleProvider } from "@/i18n/locale-context";
import { getLocale, getT } from "@/i18n/server";
import "./globals.css";

// next/font lädt die Schrift beim Build und liefert sie selbst aus – kein Abruf bei Google zur Laufzeit.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("meta.title"),
    description: t("meta.description"),
    // App-Seiten nie in Suchmaschinen; die Marketing-Seiten setzen das selbst (SITE_INDEXABLE)
    robots: { index: false, follow: false },
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={inter.variable}>
      <body className="min-h-dvh font-sans antialiased">
        <LocaleProvider locale={locale}>{children}</LocaleProvider>
      </body>
    </html>
  );
}
