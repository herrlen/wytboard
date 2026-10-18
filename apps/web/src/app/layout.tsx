import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { headers } from "next/headers";
import { Suspense, type ReactNode } from "react";
import { Analytics } from "@/components/analytics";
import { LocaleProvider } from "@/i18n/locale-context";
import { getLocale, getT } from "@/i18n/server";
import { env } from "@/lib/env";
import { matomoSiteId } from "@/lib/matomo";
import { nonceFromCsp } from "@/lib/security-headers";
import { hasOptOut, headerSignal } from "@/lib/tracking-optout";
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
  // Reichweitenmessung (ADR-006) für Website und App, nur wenn Matomo eingeschaltet ist und kein
  // Widerspruch vorliegt (Cookie wyt_optout, Do Not Track, Global Privacy Control) – dann lädt der
  // Browser nicht einmal /stat.js. Der Client prüft dasselbe noch einmal (lib/analytics.ts).
  const requestHeaders = await headers();
  const refused = hasOptOut(requestHeaders.get("cookie")) || headerSignal(requestHeaders);
  const siteId = refused ? null : matomoSiteId();
  const nonce = siteId ? nonceFromCsp(requestHeaders.get("content-security-policy")) : undefined;
  return (
    <html lang={locale} className={inter.variable}>
      <body className="min-h-dvh font-sans antialiased">
        {/* Vor den Seiten: Seine Effekte laufen zuerst, Seiten-Events landen so schon auf ihrer Seite */}
        {siteId ? (
          <Suspense fallback={null}>
            <Analytics siteId={siteId} appHost={new URL(env.APP_URL).host} nonce={nonce} />
          </Suspense>
        ) : null}
        <LocaleProvider locale={locale}>{children}</LocaleProvider>
      </body>
    </html>
  );
}
