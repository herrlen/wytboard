import Link from "next/link";
import { TEMPLATES } from "@wytboard/templates";
import { getLocale, getT } from "@/i18n/server";
import { templateText } from "@/lib/template-text";
import { appUrl } from "@/lib/urls";
import { Logo } from "./logo";

const LANDINGS = [
  ["/online-whiteboard", "marketing.footer.whiteboard"],
  ["/mindmap-online", "marketing.footer.mindmap"],
  ["/kanban-board-online", "marketing.footer.kanban"],
  ["/flussdiagramm-online", "marketing.footer.flowchart"],
  ["/miro-alternative", "marketing.footer.miro"],
] as const;

/** Fuß der Marketing-Seiten mit Produkt-, Vorlagen- und Rechts-Links. */
export async function SiteFooter() {
  const t = await getT();
  const tt = templateText(await getLocale());
  return (
    <footer className="border-t border-border bg-surface-muted">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-3">
          <Logo />
          <p className="text-text-muted">{t("marketing.footer.tagline")}</p>
        </div>
        <nav aria-label={t("marketing.footer.product")} className="flex flex-col gap-2">
          <p className="font-medium">{t("marketing.footer.product")}</p>
          {LANDINGS.map(([href, key]) => (
            <Link key={href} href={href} className="text-text-muted hover:text-text">
              {t(key)}
            </Link>
          ))}
          <a href={appUrl("/login")} className="text-text-muted hover:text-text">
            {t("marketing.nav.login")}
          </a>
        </nav>
        <nav aria-label={t("marketing.footer.templates")} className="flex flex-col gap-2">
          <p className="font-medium">{t("marketing.footer.templates")}</p>
          {TEMPLATES.slice(0, 5)
            .map(tt)
            .map((tpl) => (
              <Link
                key={tpl.slug}
                href={`/vorlagen/${tpl.slug}`}
                className="text-text-muted hover:text-text"
              >
                {tpl.name}
              </Link>
            ))}
          <Link href="/vorlagen" className="text-text-muted hover:text-text">
            {t("marketing.footer.allTemplates")}
          </Link>
        </nav>
        <nav aria-label={t("marketing.footer.legal")} className="flex flex-col gap-2">
          <p className="font-medium">{t("marketing.footer.legal")}</p>
          <Link href="/impressum" className="text-text-muted hover:text-text">
            {t("legal.imprint")}
          </Link>
          <Link href="/datenschutz" className="text-text-muted hover:text-text">
            {t("legal.privacy")}
          </Link>
          <Link href="/agb" className="text-text-muted hover:text-text">
            {t("legal.terms")}
          </Link>
          <Link href="/avv" className="text-text-muted hover:text-text">
            {t("legal.dpa")}
          </Link>
          <p className="mt-2 text-text-muted">{t("marketing.hosted")}</p>
        </nav>
      </div>
    </footer>
  );
}
