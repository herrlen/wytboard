import { redirect } from "next/navigation";
import { getT } from "@/i18n/server";
import { LocaleCorner } from "@/components/locale-corner";
import { googleEnabled } from "@/lib/auth";
import { getSession, safeNext } from "@/lib/session";
import { LegalLinks } from "@/components/legal-links";
import { ui } from "@/components/ui";
import { LoginForm } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const t = await getT();
  const { next: rawNext, error } = await searchParams;
  const next = safeNext(rawNext);
  if (await getSession()) redirect(next);

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center gap-4 bg-surface-muted px-6">
      <LocaleCorner />
      <section className={`w-full max-w-sm p-8 ${ui.card}`}>
        <p className="mb-6 text-lg font-semibold">wytboard</p>
        <h1 className="text-2xl font-semibold">{t("login.title")}</h1>
        <p className="mt-2 text-sm text-text-muted">{t("login.subtitle")}</p>
        {error ? (
          <p role="alert" className={`mt-4 ${ui.notice}`}>
            {t("login.errorLink")}
          </p>
        ) : null}
        <LoginForm
          next={next}
          googleEnabled={googleEnabled}
          texts={{
            emailLabel: t("login.emailLabel"),
            submit: t("login.submit"),
            sending: t("login.sending"),
            sentTitle: t("login.sentTitle"),
            sentText: t("login.sentText"),
            otherEmail: t("login.otherEmail"),
            or: t("login.or"),
            google: t("login.google"),
            errorGeneric: t("login.errorGeneric"),
            errorRateLimit: t("login.errorRateLimit"),
          }}
        />
      </section>
      <LegalLinks />
    </main>
  );
}
