import type { ReactNode } from "react";
import { getLocale, getT } from "@/i18n/server";

/**
 * Fließtext-Rahmen für Rechtstexte (Abstände über Kindselektoren, nur Tokens). Rechtstexte gibt
 * es nur auf Deutsch; in anderen Sprachen steht ein Hinweis davor, dass nur sie verbindlich ist.
 */
export async function LegalPage({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const t = await getT();
  return (
    <article
      lang="de"
      className="mx-auto max-w-3xl px-4 py-12 [&_a]:text-brand [&_a]:underline [&_h1]:mb-6 [&_h1]:text-3xl [&_h1]:font-semibold [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:mb-3 [&_p]:leading-relaxed [&_ul]:mb-3 [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-1"
    >
      {locale !== "de" && (
        <p
          lang={locale}
          className="rounded-ui border border-border bg-surface-muted px-4 py-3 text-sm"
        >
          {t("legal.germanOnly")}
        </p>
      )}
      {children}
    </article>
  );
}
