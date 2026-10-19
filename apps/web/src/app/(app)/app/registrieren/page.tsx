import { redirect } from "next/navigation";
import { LegalLinks } from "@/components/legal-links";
import { LocaleCorner } from "@/components/locale-corner";
import { ui } from "@/components/ui";
import { getT } from "@/i18n/server";
import { getSession, safeNext } from "@/lib/session";
import { marketingUrl } from "@/lib/urls";
import { RegisterForm } from "./register-form";

/** Registrierung mit Name, E-Mail und Passwort; das Konto entsteht erst nach dem Link (ADR-005). */
export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const t = await getT();
  const next = safeNext((await searchParams).next);
  if (await getSession()) redirect(next);

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center gap-4 bg-surface-muted px-6 py-10">
      <LocaleCorner />
      <section className={`w-full max-w-sm p-8 ${ui.card}`}>
        <p className="mb-6 text-lg font-semibold">wytboard</p>
        <h1 className="text-2xl font-semibold">{t("register.title")}</h1>
        <p className="mt-2 text-sm text-text-muted">{t("register.subtitle")}</p>
        <RegisterForm
          next={next}
          privacyUrl={marketingUrl("/datenschutz")}
          termsUrl={marketingUrl("/agb")}
        />
      </section>
      <LegalLinks />
    </main>
  );
}
