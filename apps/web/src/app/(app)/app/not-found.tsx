import Link from "next/link";
import { t } from "@/i18n";
import { ui } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface-muted px-6">
      <section className={`w-full max-w-sm p-8 text-center ${ui.card}`}>
        <h1 className="text-2xl font-semibold">{t("app.notFoundTitle")}</h1>
        <p className="mt-2 text-sm text-text-muted">{t("app.notFoundText")}</p>
        <Link href="/" className={`mt-6 ${ui.buttonSecondary}`}>
          {t("app.back")}
        </Link>
      </section>
    </main>
  );
}
