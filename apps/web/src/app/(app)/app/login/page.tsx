import { redirect } from "next/navigation";
import { getT } from "@/i18n/server";
import { LocaleCorner } from "@/components/locale-corner";
import { googleEnabled } from "@/lib/auth";
import { COMPANY_EMAIL_REQUIRED } from "@/lib/company-email";
import { oauthResumePath } from "@/lib/oauth";
import { getSession, safeNext } from "@/lib/session";
import { LegalLinks } from "@/components/legal-links";
import { ui } from "@/components/ui";
import { LoginForm } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getT();
  const params = await searchParams;
  const one = (key: string) => (typeof params[key] === "string" ? params[key] : undefined);
  const error = one("error");
  const zurueckgesetzt = one("zurueckgesetzt");
  // Anmeldung für einen Connector (claude.ai): danach geht es zur OAuth-Anfrage zurück (ADR-008)
  const oauth = await oauthResumePath(params);
  const next = oauth ?? safeNext(one("next"));
  if (await getSession()) redirect(next);

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center gap-4 bg-surface-muted px-6">
      <LocaleCorner />
      <section className={`w-full max-w-sm p-8 ${ui.card}`}>
        <p className="mb-6 text-lg font-semibold">wytboard</p>
        <h1 className="text-2xl font-semibold">{t("login.title")}</h1>
        <p className="mt-2 text-sm text-text-muted">
          {oauth ? t("login.oauthHint") : t("login.subtitle")}
        </p>
        {zurueckgesetzt ? (
          <p role="status" className={`mt-4 ${ui.notice}`}>
            {t("login.resetDone")}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className={`mt-4 ${ui.notice}`}>
            {error === COMPANY_EMAIL_REQUIRED
              ? t("auth.companyEmailRequired")
              : t("login.errorLink")}
          </p>
        ) : null}
        <LoginForm next={next} googleEnabled={googleEnabled} />
      </section>
      <LegalLinks />
    </main>
  );
}
