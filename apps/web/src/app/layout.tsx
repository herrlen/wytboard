import type { Metadata } from "next";
import { Inter } from "next/font/google";
import type { ReactNode } from "react";
import { t } from "@/i18n";
import "./globals.css";

// next/font lädt die Schrift beim Build und liefert sie selbst aus – kein Abruf bei Google zur Laufzeit.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: t("meta.title"),
  description: t("meta.description"),
  // App-Seiten nie in Suchmaschinen; die Marketing-Seiten setzen das selbst (SITE_INDEXABLE)
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="de" className={inter.variable}>
      <body className="min-h-dvh font-sans antialiased">{children}</body>
    </html>
  );
}
