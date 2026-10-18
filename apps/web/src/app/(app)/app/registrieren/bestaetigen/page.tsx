import { LegalLinks } from "@/components/legal-links";
import { LocaleCorner } from "@/components/locale-corner";
import { ui } from "@/components/ui";
import { getT } from "@/i18n/server";
import { safeNext } from "@/lib/session";
import { ConfirmForm } from "./confirm-form";

/**
 * Ziel des Links aus der Bestätigungsmail. Das Token steht im Fragment; der Aufruf allein ändert
 * nichts (Link-Scanner von Mailprogrammen öffnen Links vorab). Erst das Absenden mit dem
 * Passwort der Registrierung legt das Konto an.
 */
export default async function ConfirmRegistrationPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const t = await getT();
  const next = safeNext((await searchParams).next);
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center gap-4 bg-surface-muted px-6">
      <LocaleCorner />
      <section className={`w-full max-w-sm p-8 ${ui.card}`}>
        <p className="mb-6 text-lg font-semibold">wytboard</p>
        <h1 className="text-2xl font-semibold">{t("register.confirm.title")}</h1>
        <p className="mt-2 text-sm text-text-muted">{t("register.confirm.intro")}</p>
        <ConfirmForm next={next} />
      </section>
      <LegalLinks />
    </main>
  );
}
