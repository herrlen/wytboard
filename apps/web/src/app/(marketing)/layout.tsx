import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Analytics } from "@/components/marketing/analytics";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";
import { t } from "@/i18n";
import { env } from "@/lib/env";

/*
 * Zur Laufzeit rendern: Domains (APP_URL, MARKETING_URL) kennt erst der laufende Container,
 * nicht der Docker-Build. Statisch erzeugt würden Links und kanonische Adressen auf
 * localhost zeigen.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  metadataBase: new URL(env.MARKETING_URL),
  title: { default: t("meta.title"), template: `%s | wytboard` },
  description: t("meta.description"),
  // Bis zum Livegang (SITE_INDEXABLE=true) nicht in Suchmaschinen
  robots: env.SITE_INDEXABLE ? { index: true, follow: true } : { index: false, follow: false },
  openGraph: {
    type: "website",
    locale: "de_DE",
    siteName: "wytboard",
    title: t("meta.title"),
    description: t("meta.description"),
  },
  twitter: { card: "summary_large_image" },
};

/** Rahmen aller öffentlichen Seiten auf wytboard.com. */
export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <a
        href="#inhalt"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-30 focus:rounded-ui focus:bg-surface focus:px-3 focus:py-2"
      >
        {t("marketing.skip")}
      </a>
      <SiteHeader />
      <main id="inhalt">{children}</main>
      <SiteFooter />
      {/* Statistik ohne Cookies, nur wenn eingerichtet (MATOMO_URL + MATOMO_SITE_ID) */}
      {env.MATOMO_URL && env.MATOMO_SITE_ID ? <Analytics siteId={env.MATOMO_SITE_ID} /> : null}
    </>
  );
}
