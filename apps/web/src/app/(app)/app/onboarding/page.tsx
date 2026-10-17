import Link from "next/link";
import { redirect } from "next/navigation";
import { findJoinableWorkspace, listWorkspacesForUser } from "@wytboard/db";
import { companyDomain, TECH_LIMITS } from "@wytboard/shared";
import { getT } from "@/i18n/server";
import { LocaleCorner } from "@/components/locale-corner";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { ui } from "@/components/ui";
import { createWorkspaceAction, joinByDomainAction } from "./actions";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{
    neu?: string;
    fehler?: string;
    vorlage?: string;
    beitreten?: string;
    eigen?: string;
  }>;
}) {
  const t = await getT();
  const { neu, fehler, vorlage, beitreten, eigen } = await searchParams;
  const user = await requireUser("/onboarding");
  const [workspaces, joinable] = await Promise.all([
    listWorkspacesForUser(db, user.id),
    user.emailVerified
      ? findJoinableWorkspace(db, { userId: user.id, email: user.email })
      : Promise.resolve(null),
  ]);
  // Ohne Workspace zuerst das Angebot des eigenen Teams; mit Workspace nur auf Wunsch (Umschalter)
  const offerJoin = joinable && (workspaces.length === 0 ? !eigen : !!beitreten);
  if (workspaces.length > 0 && !neu && !offerJoin)
    redirect(
      `/w/${workspaces[0]!.workspace.slug}${vorlage ? `?vorlage=${encodeURIComponent(vorlage)}` : ""}`,
    );

  if (offerJoin) {
    const ownParams = new URLSearchParams({
      eigen: "1",
      ...(workspaces.length ? { neu: "1" } : {}),
    });
    if (vorlage) ownParams.set("vorlage", vorlage);
    return (
      <main className="relative flex min-h-dvh items-center justify-center bg-surface-muted px-6">
        <LocaleCorner />
        <section className={`w-full max-w-md p-8 ${ui.card}`}>
          <p className="mb-6 text-lg font-semibold">wytboard</p>
          <h1 className="text-2xl font-semibold">
            {t("onboarding.join.title", { workspace: joinable.name })}
          </h1>
          <p className="mt-2 text-sm text-text-muted">
            {t("onboarding.join.text", { domain: companyDomain(user.email) ?? "" })}
          </p>
          {fehler === "beitritt" ? (
            <p role="alert" className={`mt-4 ${ui.notice}`}>
              {t("onboarding.join.error")}
            </p>
          ) : null}
          <form action={joinByDomainAction} className="mt-6 flex flex-col gap-3">
            <input type="hidden" name="workspaceId" value={joinable.id} />
            {vorlage ? <input type="hidden" name="vorlage" value={vorlage} /> : null}
            <button type="submit" className={ui.button}>
              {t("onboarding.join.button")}
            </button>
            <Link href={`/onboarding?${ownParams}`} className={ui.buttonSecondary}>
              {t("onboarding.join.createOwn")}
            </Link>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-surface-muted px-6">
      <LocaleCorner />
      <section className={`w-full max-w-md p-8 ${ui.card}`}>
        <h1 className="text-2xl font-semibold">
          {workspaces.length > 0 ? t("onboarding.titleNew") : t("onboarding.title")}
        </h1>
        <p className="mt-2 text-sm text-text-muted">{t("onboarding.subtitle")}</p>
        {fehler === "beitritt" ? (
          <p role="alert" className={`mt-4 ${ui.notice}`}>
            {t("onboarding.join.error")}
          </p>
        ) : fehler ? (
          <p role="alert" className={`mt-4 ${ui.notice}`}>
            {t("onboarding.error")}
          </p>
        ) : null}
        <form action={createWorkspaceAction} className="mt-6 flex flex-col gap-3">
          {vorlage ? <input type="hidden" name="vorlage" value={vorlage} /> : null}
          <label className={ui.label} htmlFor="name">
            {t("onboarding.nameLabel")}
          </label>
          <input
            id="name"
            name="name"
            required
            maxLength={80}
            defaultValue={user.name}
            className={ui.input}
          />
          <label className={ui.label} htmlFor="workspaceName">
            {t("onboarding.workspaceLabel")}
          </label>
          <input
            id="workspaceName"
            name="workspaceName"
            required
            minLength={2}
            maxLength={TECH_LIMITS.workspaceNameMaxLength}
            placeholder={t("onboarding.workspacePlaceholder")}
            className={ui.input}
          />
          <button type="submit" className={`mt-2 ${ui.button}`}>
            {t("onboarding.submit")}
          </button>
        </form>
      </section>
    </main>
  );
}
