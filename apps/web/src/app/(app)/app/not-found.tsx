import Link from "next/link";
import { getT } from "@/i18n/server";
import { ui } from "@/components/ui";

export default async function NotFound() {
  const t = await getT();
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
