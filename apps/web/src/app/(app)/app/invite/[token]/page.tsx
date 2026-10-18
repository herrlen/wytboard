import Link from "next/link";
import { findOpenInvitation } from "@wytboard/db";
import { getT } from "@/i18n/server";
import { LocaleCorner } from "@/components/locale-corner";
import { signOutAction } from "@/lib/actions";
import { db } from "@/lib/db";
import { getSession, requirePasswordSet } from "@/lib/session";
import { hashToken } from "@/lib/tokens";
import { ui } from "@/components/ui";
import { acceptInvitationAction } from "./actions";

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const t = await getT();
  const { token } = await params;
  const found = token.length <= 100 ? await findOpenInvitation(db, hashToken(token)) : null;
  const session = await getSession();
  // Über den Einladungslink angemeldet, aber noch ohne Passwort: erst festlegen, dann beitreten.
  if (session) await requirePasswordSet(session.user.id, `/invite/${token}`);

  let body;
  if (!found) {
    body = (
      <>
        <p className="mt-2 text-sm text-text-muted">{t("invite.gone")}</p>
        <Link href="/" className={`mt-6 ${ui.buttonSecondary}`}>
          {t("invite.toApp")}
        </Link>
      </>
    );
  } else if (!session) {
    body = (
      <>
        <p className="mt-2 text-sm text-text-muted">
          {t("invite.loginToJoin", { email: found.invitation.email })}
        </p>
        <Link
          href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`}
          className={`mt-6 ${ui.button}`}
        >
          {t("invite.login")}
        </Link>
        {/* Wer noch kein Konto hat, registriert sich und kommt nach der Bestätigung hierher zurück */}
        <p className="mt-4 text-center text-sm text-text-muted">
          {t("invite.noAccount")}{" "}
          <Link
            href={`/registrieren?next=${encodeURIComponent(`/invite/${token}`)}`}
            className="rounded-ui font-medium text-brand underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
          >
            {t("invite.register")}
          </Link>
        </p>
      </>
    );
  } else if (session.user.email.toLowerCase() !== found.invitation.email) {
    body = (
      <>
        <p className="mt-2 text-sm text-text-muted">
          {t("invite.wrongUser", { invited: found.invitation.email, current: session.user.email })}
        </p>
        <form action={signOutAction} className="mt-6">
          <button type="submit" className={ui.buttonSecondary}>
            {t("invite.switchUser")}
          </button>
        </form>
      </>
    );
  } else {
    body = (
      <form action={acceptInvitationAction} className="mt-6">
        <input type="hidden" name="token" value={token} />
        <button type="submit" className={ui.button}>
          {t("invite.join")}
        </button>
      </form>
    );
  }

  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-surface-muted px-6">
      <LocaleCorner />
      <section className={`w-full max-w-md p-8 ${ui.card}`}>
        <p className="mb-6 text-lg font-semibold">wytboard</p>
        <h1 className="text-2xl font-semibold">
          {found ? t("invite.title", { workspace: found.workspace.name }) : t("invite.toApp")}
        </h1>
        {body}
      </section>
    </main>
  );
}
