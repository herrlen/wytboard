import { t } from "@/i18n";
import { LegalLinks } from "@/components/legal-links";

export default function MarketingHome() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col items-center justify-center gap-6 px-6 text-center">
      <div className="flex gap-2" aria-hidden="true">
        <span className="size-6 rotate-[-4deg] rounded-sm bg-sticky-yellow shadow-soft" />
        <span className="size-6 rotate-[3deg] rounded-sm bg-sticky-pink shadow-soft" />
        <span className="size-6 rotate-[-2deg] rounded-sm bg-sticky-blue shadow-soft" />
      </div>
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
        wytboard <span className="text-text-muted">– {t("marketing.comingSoon")}</span>
      </h1>
      <p className="text-lg text-text-muted">{t("marketing.claim")}</p>
      <p className="text-sm font-medium text-brand">{t("marketing.hosted")}</p>
      <LegalLinks className="mt-6" />
    </main>
  );
}
