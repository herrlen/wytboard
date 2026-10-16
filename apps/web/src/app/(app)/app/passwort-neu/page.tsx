import { LegalLinks } from "@/components/legal-links";
import { LocaleCorner } from "@/components/locale-corner";
import { ui } from "@/components/ui";
import { getT } from "@/i18n/server";
import { ResetForm } from "./reset-form";

/** Ziel des Links aus der Mail „Passwort zurücksetzen“. Das Token steht im Fragment. */
export default async function ResetPasswordPage() {
  const t = await getT();
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center gap-4 bg-surface-muted px-6">
      <LocaleCorner />
      <section className={`w-full max-w-sm p-8 ${ui.card}`}>
        <p className="mb-6 text-lg font-semibold">wytboard</p>
        <h1 className="text-2xl font-semibold">{t("password.reset.title")}</h1>
        <p className="mt-2 text-sm text-text-muted">{t("password.reset.intro")}</p>
        <ResetForm />
      </section>
      <LegalLinks />
    </main>
  );
}
