import Link from "next/link";
import { LegalLinks } from "@/components/legal-links";
import type { ReactNode } from "react";
import { findJoinableWorkspace, listWorkspacesForUser } from "@wytboard/db";
import { LocaleSwitch } from "@/components/locale-switch";
import { getLocale, getT } from "@/i18n/server";
import { signOutAction } from "@/lib/actions";
import { requireMember } from "@/lib/authz";
import { db } from "@/lib/db";
import { ui } from "@/components/ui";

export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const t = await getT();
  const locale = await getLocale();
  const { slug } = await params;
  const { user, workspace } = await requireMember({ slug }, `/w/${slug}`);
  const [workspaces, joinable] = await Promise.all([
    listWorkspacesForUser(db, user.id),
    // Das eigene Team über die Firmen-Domain (ADR-002) – Beitritt erst nach Bestätigung
    user.emailVerified
      ? findJoinableWorkspace(db, { userId: user.id, email: user.email })
      : Promise.resolve(null),
  ]);
  const base = `/w/${workspace.slug}`;

  return (
    <div className="min-h-dvh bg-surface-muted">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-6 py-3">
          <Link href={base} className="font-semibold">
            wytboard
          </Link>
          <details className="relative">
            <summary className={`cursor-pointer list-none ${ui.buttonGhost}`}>
              <span className="font-medium text-text">{workspace.name}</span>
              <span aria-hidden="true">▾</span>
              <span className="sr-only">{t("app.switchWorkspace")}</span>
            </summary>
            <div className={`absolute z-10 mt-2 flex min-w-56 flex-col p-2 ${ui.card}`}>
              {workspaces.map((m) => (
                <Link
                  key={m.workspace.id}
                  href={`/w/${m.workspace.slug}`}
                  className="rounded-ui px-3 py-2 text-sm hover:bg-surface-muted"
                >
                  {m.workspace.name}
                </Link>
              ))}
              {joinable ? (
                <Link
                  href="/onboarding?beitreten=1"
                  className="rounded-ui px-3 py-2 text-sm text-brand hover:bg-surface-muted"
                >
                  {t("app.joinTeam", { workspace: joinable.name })}
                </Link>
              ) : null}
              <Link
                href="/onboarding?neu=1"
                className="rounded-ui px-3 py-2 text-sm text-brand hover:bg-surface-muted"
              >
                + {t("app.newWorkspace")}
              </Link>
            </div>
          </details>
          <nav className="flex gap-1">
            <Link href={base} className={ui.buttonGhost}>
              {t("dashboard.boards")}
            </Link>
            <Link href={`${base}/papierkorb`} className={ui.buttonGhost}>
              {t("dashboard.trash")}
            </Link>
            <Link href={`${base}/mitglieder`} className={ui.buttonGhost}>
              {t("dashboard.members")}
            </Link>
            <Link href={`${base}/einstellungen`} className={ui.buttonGhost}>
              {t("dashboard.settings")}
            </Link>
            <Link href={`${base}/claude`} className={ui.buttonGhost}>
              {t("dashboard.claude")}
            </Link>
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <LocaleSwitch locale={locale} label={t("locale.label")} />
            <Link
              href={`${base}/einstellungen#passwort`}
              className="rounded-ui text-sm text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-brand"
            >
              <span>{user.name}</span>
              <span className="sr-only"> – {t("app.account")}</span>
            </Link>
            <form action={signOutAction}>
              <button type="submit" className={ui.buttonGhost}>
                {t("app.signOut")}
              </button>
            </form>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-6 py-8">{children}</div>
      <LegalLinks className="mx-auto max-w-6xl px-6 pb-8" />
    </div>
  );
}
