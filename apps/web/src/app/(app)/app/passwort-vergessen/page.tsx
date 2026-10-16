import { TECH_LIMITS } from "@wytboard/shared";
import { LegalLinks } from "@/components/legal-links";
import { LocaleCorner } from "@/components/locale-corner";
import { ui } from "@/components/ui";
import { getT } from "@/i18n/server";
import { ForgotForm } from "./forgot-form";

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string }>;
}) {
  const t = await getT();
  const email = String((await searchParams).email ?? "").slice(0, 320);
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center gap-4 bg-surface-muted px-6">
      <LocaleCorner />
      <section className={`w-full max-w-sm p-8 ${ui.card}`}>
        <p className="mb-6 text-lg font-semibold">wytboard</p>
        <h1 className="text-2xl font-semibold">{t("password.forgot.title")}</h1>
        <p className="mt-2 text-sm text-text-muted">
          {t("password.forgot.intro", { minutes: TECH_LIMITS.passwordResetTtlMinutes })}
        </p>
        <ForgotForm initialEmail={email} />
      </section>
      <LegalLinks />
    </main>
  );
}
