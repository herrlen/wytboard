import { configuredProviders } from "@wytboard/ai";
import { aiCreditsUsed, getAiSettings } from "@wytboard/db";
import { AI_PROVIDERS, hasWorkspaceRole, limitsFor } from "@wytboard/shared";
import { notFound } from "next/navigation";
import { ui } from "@/components/ui";
import { t } from "@/i18n";
import { requireMember } from "@/lib/authz";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { saveAiSettingsAction } from "./actions";

export default async function SettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ gespeichert?: string; fehler?: string }>;
}) {
  const { slug } = await params;
  const search = await searchParams;
  const { workspace, role } = await requireMember({ slug });
  const isAdmin = hasWorkspaceRole(role, "admin");
  const [settings, used] = await Promise.all([
    getAiSettings(db, workspace.id),
    aiCreditsUsed(db, workspace.id),
  ]);
  if (!settings) notFound();
  const configured = configuredProviders(env);
  const limit = limitsFor(workspace.plan).aiCreditsPerMonth;

  return (
    <section className="flex max-w-3xl flex-col gap-8">
      <h1 className="text-2xl font-semibold">{t("settings.title")}</h1>

      {search.gespeichert ? (
        <p role="status" className={ui.notice}>
          {t("settings.saved")}
        </p>
      ) : null}
      {search.fehler === "anbieter" ? (
        <p role="alert" className={ui.notice}>
          {t("settings.ai.notConfigured")}
        </p>
      ) : null}
      {search.fehler === "eingabe" || search.fehler === "rate" ? (
        <p role="alert" className={ui.notice}>
          {t(search.fehler === "rate" ? "members.rateLimit" : "dashboard.invalid")}
        </p>
      ) : null}

      <form action={saveAiSettingsAction} className={`${ui.card} flex flex-col gap-5 p-6`}>
        <input type="hidden" name="workspaceId" value={workspace.id} />
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-medium">{t("settings.ai.title")}</h2>
          <p className="text-sm text-text-muted">{t("settings.ai.intro")}</p>
        </div>

        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            name="enabled"
            defaultChecked={settings.enabled}
            disabled={!isAdmin}
            className="size-4"
          />
          <span className="font-medium">{t("settings.ai.enable")}</span>
        </label>
        {settings.enabled && settings.enabledAt ? (
          <p className="text-sm text-text-muted">
            {t("settings.ai.enabledAt", { date: formatDate(settings.enabledAt) })}
          </p>
        ) : null}

        <fieldset className="flex flex-col gap-2" disabled={!isAdmin}>
          <legend className="mb-1 font-medium">{t("settings.ai.provider")}</legend>
          {AI_PROVIDERS.map((p) => (
            <label key={p} className="flex items-start gap-3">
              <input
                type="radio"
                name="provider"
                value={p}
                defaultChecked={settings.provider === p}
                className="mt-1 size-4"
              />
              <span className="flex flex-col">
                <span>
                  {t(`settings.ai.providers.${p}.name`)}
                  {!configured.includes(p) ? (
                    <span className="text-text-muted"> – {t("settings.ai.unavailable")}</span>
                  ) : null}
                </span>
                <span className="text-sm text-text-muted">
                  {t(`settings.ai.providers.${p}.privacy`)}
                </span>
              </span>
            </label>
          ))}
        </fieldset>

        <div className={`${ui.notice} flex flex-col gap-1 text-sm`}>
          <strong>{t("settings.ai.privacyTitle")}</strong>
          <span>{t("settings.ai.privacy")}</span>
        </div>

        <p className="text-sm">
          {limit === null
            ? t("settings.ai.usageUnlimited", { used })
            : t("settings.ai.usage", { used, limit })}{" "}
          <span className="text-text-muted">{t("settings.ai.usageHint")}</span>
        </p>

        {isAdmin ? (
          <div>
            <button type="submit" className={ui.button}>
              {t("settings.save")}
            </button>
          </div>
        ) : (
          <p className="text-sm text-text-muted">{t("settings.adminOnly")}</p>
        )}
      </form>
    </section>
  );
}
