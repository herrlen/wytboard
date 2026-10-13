import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";
import { t } from "@/i18n";
import { env } from "@/lib/env";

export const metadata: Metadata = {
  metadataBase: new URL(env.MARKETING_URL),
  title: { default: t("meta.title"), template: `%s | wytboard` },
  description: t("meta.description"),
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
    </>
  );
}
