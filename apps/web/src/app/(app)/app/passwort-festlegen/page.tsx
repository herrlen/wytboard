import { redirect } from "next/navigation";
import { LegalLinks } from "@/components/legal-links";
import { LocaleCorner } from "@/components/locale-corner";
import { ui } from "@/components/ui";
import { getT } from "@/i18n/server";
import { signOutAction } from "@/lib/actions";
import { hasPassword, requireSession, safeNext } from "@/lib/session";
import { SetPasswordForm } from "./set-password-form";

/**
 * Pflichtseite nach der ersten Anmeldung ohne Passwort (Magic Link, Einladung, Google):
 * `requireUser` leitet jede App-Seite hierher, bis ein Passwort gesetzt ist.
 */
export default async function SetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const t = await getT();
  const next = safeNext((await searchParams).next);
  const session = await requireSession("/passwort-festlegen");
  if (await hasPassword(session.user.id)) redirect(next);

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center gap-4 bg-surface-muted px-6">
      <LocaleCorner />
      <section className={`w-full max-w-sm p-8 ${ui.card}`}>
        <p className="mb-6 text-lg font-semibold">wytboard</p>
        <h1 className="text-2xl font-semibold">{t("password.set.title")}</h1>
        <p className="mt-2 text-sm text-text-muted">{t("password.set.intro")}</p>
        <p className="mt-2 text-sm">{t("password.set.account", { email: session.user.email })}</p>
        <SetPasswordForm next={next} email={session.user.email} />
        <form action={signOutAction} className="mt-4">
          <button type="submit" className={ui.buttonGhost}>
            {t("password.set.signOut")}
          </button>
        </form>
      </section>
      <LegalLinks />
    </main>
  );
}
