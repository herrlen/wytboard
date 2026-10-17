import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { findMembership, listWorkspacesForUser } from "@wytboard/db";
import { LegalLinks } from "@/components/legal-links";
import { ui } from "@/components/ui";
import { getT } from "@/i18n/server";
import { signOutAction } from "@/lib/actions";
import { db } from "@/lib/db";
import { OPERATOR } from "@/lib/operator";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("app.locked.title"), robots: { index: false, follow: false } };
}

/**
 * „Workspace gesperrt“ (ADR-003): Hierhin leitet requireMember Mitglieder eines gesperrten
 * Workspaces. Nicht-Mitglieder bekommen wie überall 404, nach dem Entsperren geht es zurück.
 */
export default async function LockedWorkspacePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const user = await requireUser(`/w/${slug}`);
  const membership = await findMembership(db, { slug }, user.id);
  if (!membership) notFound();
  if (!membership.workspace.lockedAt) redirect(`/w/${membership.workspace.slug}`);
  const t = await getT();
  const others = (await listWorkspacesForUser(db, user.id)).filter(
    (m) => m.workspace.id !== membership.workspace.id && !m.workspace.lockedAt,
  );

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-surface-muted px-6">
      <section className={`w-full max-w-md p-8 ${ui.card}`}>
        <h1 className="text-2xl font-semibold">{t("app.locked.title")}</h1>
        <p className="mt-3 text-sm text-text-muted">
          {t("app.locked.text", { workspace: membership.workspace.name })}
        </p>
        <p className="mt-3 text-sm text-text-muted">
          {t("app.locked.contact", { email: OPERATOR.email })}
        </p>
        {others.length ? (
          <nav aria-labelledby="other-workspaces" className="mt-6">
            <h2 id="other-workspaces" className="text-sm font-medium">
              {t("app.locked.otherWorkspaces")}
            </h2>
            <ul className="mt-2 flex flex-col gap-1">
              {others.map((m) => (
                <li key={m.workspace.id}>
                  <Link href={`/w/${m.workspace.slug}`} className="text-sm text-brand underline">
                    {m.workspace.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/onboarding?neu=1" className={ui.buttonSecondary}>
            {t("app.newWorkspace")}
          </Link>
          <form action={signOutAction}>
            <button type="submit" className={ui.buttonSecondary}>
              {t("app.signOut")}
            </button>
          </form>
        </div>
      </section>
      <LegalLinks />
    </main>
  );
}
