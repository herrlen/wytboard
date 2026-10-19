import type { Metadata } from "next";
import { listApiTokens, listOAuthConnections } from "@wytboard/db";
import { hasWorkspaceRole, TECH_LIMITS } from "@wytboard/shared";
import { ui } from "@/components/ui";
import { getLocale, getT } from "@/i18n/server";
import { requireMember } from "@/lib/authz";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { MCP_RESOURCE } from "@/lib/mcp-resource";
import { disconnectAppAction, revokeTokenAction } from "./actions";
import { CopyField } from "./copy-field";
import { TokenForm } from "./token-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("claude.title") };
}

/**
 * Claude / MCP (ADR-008): Connector-Adresse für claude.ai und Claude Desktop, eigene verbundene
 * Apps, Workspace-API-Tokens für Claude Code (anlegen und widerrufen nur Owner/Admin) und eine
 * kurze Hilfe.
 */
export default async function ClaudePage({ params }: { params: Promise<{ slug: string }> }) {
  const t = await getT();
  const locale = await getLocale();
  const { slug } = await params;
  const { user, workspace, role } = await requireMember({ slug });
  const isAdmin = hasWorkspaceRole(role, "admin");
  const [apps, tokens] = await Promise.all([
    listOAuthConnections(db, workspace.id, user.id),
    isAdmin ? listApiTokens(db, workspace.id) : Promise.resolve([]),
  ]);
  const active = tokens.filter((tok) => !tok.revokedAt && !tok.expired);
  const date = (d: Date) => formatDate(d, locale);

  return (
    <section className="flex max-w-3xl flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{t("claude.title")}</h1>
        <p className="text-text-muted">{t("claude.intro")}</p>
        <p className="text-sm text-text-muted">{t("claude.privacy")}</p>
      </header>

      <div
        className={`${ui.card} flex flex-col gap-4 p-6`}
        role="region"
        aria-labelledby="connector-heading"
      >
        <h2 id="connector-heading" className="text-lg font-medium">
          {t("claude.connector.title")}
        </h2>
        <ol className="list-decimal pl-5 text-sm text-text-muted">
          <li>{t("claude.connector.step1")}</li>
          <li>{t("claude.connector.step2")}</li>
          <li>{t("claude.connector.step3")}</li>
        </ol>
        <CopyField id="mcp-url" label={t("claude.connector.urlLabel")} value={MCP_RESOURCE} />
      </div>

      <div
        className={`${ui.card} flex flex-col gap-3 p-6`}
        role="region"
        aria-labelledby="apps-heading"
      >
        <h2 id="apps-heading" className="text-lg font-medium">
          {t("claude.apps.title")}
        </h2>
        {apps.length === 0 ? (
          <p className="text-sm text-text-muted">{t("claude.apps.none")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {apps.map((app) => {
              const name = app.name ?? t("oauth.unnamed");
              return (
                <li key={app.clientId} className="flex flex-wrap items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{name}</p>
                    <p className="text-sm text-text-muted">
                      {t("claude.apps.since", { date: date(app.createdAt) })}
                    </p>
                  </div>
                  <form action={disconnectAppAction}>
                    <input type="hidden" name="workspaceId" value={workspace.id} />
                    <input type="hidden" name="clientId" value={app.clientId} />
                    <button
                      type="submit"
                      className={ui.buttonSecondary}
                      aria-label={t("claude.apps.disconnectLabel", { name })}
                    >
                      {t("claude.apps.disconnect")}
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div
        className={`${ui.card} flex flex-col gap-4 p-6`}
        role="region"
        aria-labelledby="tokens-heading"
      >
        <div className="flex flex-col gap-1">
          <h2 id="tokens-heading" className="text-lg font-medium">
            {t("claude.tokens.title")}
          </h2>
          <p className="text-sm text-text-muted">{t("claude.tokens.intro")}</p>
        </div>
        {isAdmin ? (
          <>
            <TokenForm workspaceId={workspace.id} mcpUrl={MCP_RESOURCE} />
            <p className="text-sm text-text-muted">
              {t("claude.tokens.count", {
                count: active.length,
                max: TECH_LIMITS.mcpTokensPerWorkspace,
              })}
            </p>
            {tokens.length > 0 ? (
              <ul className="flex flex-col divide-y divide-border">
                {tokens.map((tok) => {
                  const { expired } = tok;
                  const status = tok.revokedAt
                    ? t("claude.tokens.revoked")
                    : expired
                      ? t("claude.tokens.expired")
                      : tok.expiresAt
                        ? t("claude.tokens.expiresOn", { date: date(tok.expiresAt) })
                        : t("claude.tokens.noExpiry");
                  return (
                    <li key={tok.id} className="flex flex-wrap items-center gap-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{tok.name}</p>
                        <p className="text-sm text-text-muted">
                          {t("claude.tokens.meta", {
                            by: tok.createdBy ?? "–",
                            date: date(tok.createdAt),
                          })}{" "}
                          ·{" "}
                          {tok.lastUsedAt
                            ? t("claude.tokens.lastUsed", { date: date(tok.lastUsedAt) })
                            : t("claude.tokens.neverUsed")}{" "}
                          · {status}
                        </p>
                      </div>
                      {!tok.revokedAt && !expired ? (
                        <form action={revokeTokenAction}>
                          <input type="hidden" name="workspaceId" value={workspace.id} />
                          <input type="hidden" name="tokenId" value={tok.id} />
                          <button
                            type="submit"
                            className={ui.buttonSecondary}
                            aria-label={t("claude.tokens.revokeLabel", { name: tok.name })}
                          >
                            {t("claude.tokens.revoke")}
                          </button>
                        </form>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </>
        ) : (
          <p className={ui.notice}>{t("claude.tokens.adminOnly")}</p>
        )}
      </div>

      <div
        className={`${ui.card} flex flex-col gap-3 p-6`}
        role="region"
        aria-labelledby="help-heading"
      >
        <h2 id="help-heading" className="text-lg font-medium">
          {t("claude.help.title")}
        </h2>
        <p className="text-sm text-text-muted">{t("claude.help.tools")}</p>
        <p className="text-sm text-text-muted">{t("claude.help.rights")}</p>
        <p className="text-sm font-medium">{t("claude.help.examplesTitle")}</p>
        <ul className="list-disc pl-5 text-sm text-text-muted">
          <li>{t("claude.help.example1")}</li>
          <li>{t("claude.help.example2")}</li>
          <li>{t("claude.help.example3")}</li>
        </ul>
      </div>
    </section>
  );
}
