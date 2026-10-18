import Link from "next/link";
import { LocaleSwitch } from "@/components/locale-switch";
import { getLocale, getT } from "@/i18n/server";
import { appUrl } from "@/lib/urls";
import { Logo } from "./logo";

/** Kopf der Marketing-Seiten: Logo, Navigation, Anmelden, „Kostenlos starten“. */
export async function SiteHeader() {
  const t = await getT();
  const locale = await getLocale();
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-surface/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4 sm:gap-6">
        <Link href="/" aria-label={t("marketing.nav.home")}>
          <Logo />
        </Link>
        <nav aria-label={t("marketing.nav.label")} className="hidden gap-5 text-sm sm:flex">
          <Link href="/#funktionen" className="text-text-muted hover:text-text">
            {t("marketing.nav.features")}
          </Link>
          <Link href="/#einsatz" className="text-text-muted hover:text-text">
            {t("marketing.nav.useCases")}
          </Link>
          <Link href="/vorlagen" className="text-text-muted hover:text-text">
            {t("marketing.nav.templates")}
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-3 text-sm whitespace-nowrap">
          <LocaleSwitch locale={locale} label={t("locale.label")} />
          {/* Schmal nur „Kostenlos starten“ (Registrierung, von dort zur Anmeldung) – Platz für die Sprache */}
          <a href={appUrl("/login")} className="hidden text-text-muted hover:text-text sm:inline">
            {t("marketing.nav.login")}
          </a>
          <a
            href={appUrl("/registrieren")}
            data-cta="header"
            className="rounded-ui bg-brand px-3 py-1.5 font-medium text-brand-contrast hover:bg-brand-hover"
          >
            {t("marketing.cta.start")}
          </a>
        </div>
      </div>
    </header>
  );
}
