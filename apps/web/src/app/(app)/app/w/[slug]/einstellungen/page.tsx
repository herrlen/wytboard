import { aiCreditsUsed, getAiSettings } from "@wytboard/db";
import { hasWorkspaceRole, TECH_LIMITS } from "@wytboard/shared";
import { notFound } from "next/navigation";
import { ui } from "@/components/ui";
import { getLocale, getT } from "@/i18n/server";
import { requireMember } from "@/lib/authz";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { removeAiKeyAction, saveAiEnabledAction, saveAiKeyAction } from "./actions";
import { ChangePasswordForm } from "./change-password-form";
import { requestPasswordResetAction } from "./password-actions";

const SAVED = {
  "1": "settings.saved",
  schluessel: "settings.ai.keySaved",
  entfernt: "settings.ai.keyRemoved",
} as const;
const ERRORS = {
  schluessel: "settings.ai.keyInvalid",
  anthropic: "settings.ai.keyUnreachable",
  "ohne-schluessel": "settings.ai.needsKey",
  rate: "members.rateLimit",
  "passwort-rate": "password.errors.rateLimit",
} as const;

export default async function SettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ gespeichert?: string; fehler?: string }>;
}) {
  const t = await getT();
  const locale = await getLocale();
  const { slug } = await params;
  const search = await searchParams;
  const { user, workspace, role } = await requireMember({ slug });
  const isAdmin = hasWorkspaceRole(role, "admin");
  const [settings, used] = await Promise.all([
    getAiSettings(db, workspace.id),
    aiCreditsUsed(db, workspace.id),
  ]);
  if (!settings) notFound();
  const saved = SAVED[search.gespeichert as keyof typeof SAVED];
  const resetSent = search.gespeichert === "passwort-link";
  const error = ERRORS[search.fehler as keyof typeof ERRORS];

  return (
    <section className="flex max-w-3xl flex-col gap-8">
      <h1 className="text-2xl font-semibold">{t("settings.title")}</h1>

      {saved ? (
        <p role="status" className={ui.notice}>
          {t(saved)}
        </p>
      ) : null}
      {resetSent ? (
        <p role="status" className={ui.notice}>
          {t("settings.password.resetSent", {
            email: user.email,
            minutes: TECH_LIMITS.passwordResetTtlMinutes,
          })}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className={ui.notice}>
          {t(error)}
        </p>
      ) : null}

      {/* Persönlich, nicht pro Workspace: das Passwort des eigenen Kontos */}
      <div id="passwort" className={`${ui.card} flex scroll-mt-8 flex-col gap-6 p-6`}>
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-medium">{t("settings.password.title")}</h2>
          <p className="text-sm text-text-muted">
            {t("settings.password.intro", { email: user.email })}
          </p>
        </div>
        <ChangePasswordForm email={user.email} />
        <form
          action={requestPasswordResetAction}
          className="flex flex-col items-start gap-2 border-t border-border pt-5"
        >
          <input type="hidden" name="slug" value={workspace.slug} />
          <h3 className="font-medium">{t("settings.password.resetTitle")}</h3>
          <p className="text-sm text-text-muted">
            {t("settings.password.resetIntro", { email: user.email })}
          </p>
          <button type="submit" className={ui.buttonSecondary}>
            {t("settings.password.resetButton")}
          </button>
        </form>
      </div>

      <div className={`${ui.card} flex flex-col gap-6 p-6`}>
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-medium">{t("settings.ai.title")}</h2>
          <p className="text-sm text-text-muted">{t("settings.ai.intro")}</p>
        </div>

        {/* 1. Eigener Anthropic-Schlüssel */}
        <div className="flex flex-col gap-2">
          <h3 className="font-medium">{t("settings.ai.keyTitle")}</h3>
          <p className="text-sm text-text-muted">{t("settings.ai.keyIntro")}</p>
          {settings.hasKey ? (
            <p className="text-sm">
              {t("settings.ai.keyStored", { hint: settings.keyHint ?? "" })}
            </p>
          ) : null}
          {isAdmin ? (
            <div className="flex flex-wrap items-end gap-2">
              <form action={saveAiKeyAction} className="flex flex-1 flex-wrap items-end gap-2">
                <input type="hidden" name="workspaceId" value={workspace.id} />
                <label className="flex min-w-64 flex-1 flex-col gap-1 text-sm">
                  {settings.hasKey ? t("settings.ai.keyReplace") : t("settings.ai.keyLabel")}
                  <input
                    type="password"
                    name="apiKey"
                    required
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="sk-ant-…"
                    className={ui.input}
                  />
                </label>
                <button type="submit" className={ui.button}>
                  {t("settings.ai.keySave")}
                </button>
              </form>
              {settings.hasKey ? (
                <form action={removeAiKeyAction}>
                  <input type="hidden" name="workspaceId" value={workspace.id} />
                  <button type="submit" className={ui.buttonSecondary}>
                    {t("settings.ai.keyRemove")}
                  </button>
                </form>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* 2. Opt-in */}
        <form
          action={saveAiEnabledAction}
          className="flex flex-col gap-3 border-t border-border pt-5"
        >
          <input type="hidden" name="workspaceId" value={workspace.id} />
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              name="enabled"
              defaultChecked={settings.enabled}
              disabled={!isAdmin || !settings.hasKey}
              className="size-4"
            />
            <span className="font-medium">{t("settings.ai.enable")}</span>
          </label>
          {!settings.hasKey ? (
            <p className="text-sm text-text-muted">{t("settings.ai.needsKey")}</p>
          ) : null}
          {settings.enabled && settings.enabledAt ? (
            <p className="text-sm text-text-muted">
              {t("settings.ai.enabledAt", { date: formatDate(settings.enabledAt, locale) })}
            </p>
          ) : null}
          {isAdmin && settings.hasKey ? (
            <div>
              <button type="submit" className={ui.button}>
                {t("settings.save")}
              </button>
            </div>
          ) : null}
        </form>

        <div className={`${ui.notice} flex flex-col gap-1 text-sm`}>
          <strong>{t("settings.ai.privacyTitle")}</strong>
          <span>{t("settings.ai.privacy")}</span>
        </div>

        <p className="text-sm">{t("settings.ai.usage", { used })}</p>
        {!isAdmin ? <p className="text-sm text-text-muted">{t("settings.adminOnly")}</p> : null}
      </div>
    </section>
  );
}
