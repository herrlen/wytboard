import { listMembers, listOpenInvitations } from "@wytboard/db";
import {
  assignableRoles,
  emailDomain,
  hasWorkspaceRole,
  isFreemailDomain,
  type WorkspaceRole,
} from "@wytboard/shared";
import { getLocale, getT } from "@/i18n/server";
import { requireMember } from "@/lib/authz";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { TrackEvent } from "@/components/analytics";
import { ui } from "@/components/ui";
import {
  changeRoleAction,
  inviteAction,
  removeMemberAction,
  revokeInvitationAction,
  setDomainJoinAction,
} from "./actions";

export default async function MembersPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    eingeladen?: string;
    mitglied?: string;
    fehler?: string;
    adressen?: string;
    domain?: string;
  }>;
}) {
  const t = await getT();
  const locale = await getLocale();
  const roleLabel = (role: WorkspaceRole) => t(`members.roles.${role}`);
  const { slug } = await params;
  const search = await searchParams;
  const { user, workspace, role } = await requireMember({ slug });
  const isAdmin = hasWorkspaceRole(role, "admin");
  const [members, invitations] = await Promise.all([
    listMembers(db, workspace.id),
    isAdmin ? listOpenInvitations(db, workspace.id) : Promise.resolve([]),
  ]);
  const roles = assignableRoles(role);
  // Angezeigt wird die beanspruchte Domain, sonst die der eigenen Adresse (ADR-002)
  const ownDomain = emailDomain(user.email);
  const shownDomain = workspace.domain ?? ownDomain ?? "";
  const canClaim = !!workspace.domain || (!!ownDomain && !isFreemailDomain(ownDomain));

  return (
    <section className="flex max-w-3xl flex-col gap-8">
      <h1 className="text-2xl font-semibold">{t("members.title")}</h1>

      {search.eingeladen ? (
        <p role="status" className={ui.notice}>
          {t("members.sent", { emails: search.eingeladen.split(",").join(", ") })}
        </p>
      ) : null}
      {/* Reichweitenmessung: nur die Anzahl, nie die Adressen */}
      {search.eingeladen ? (
        <TrackEvent
          category="Team"
          action="Member invited"
          value={search.eingeladen.split(",").length}
        />
      ) : null}
      {search.mitglied ? (
        <p role="status" className={ui.notice}>
          {t("members.already", { emails: search.mitglied.split(",").join(", ") })}
        </p>
      ) : null}
      {search.fehler === "owner" ? (
        <p role="alert" className={ui.notice}>
          {t("members.lastOwner")}
        </p>
      ) : null}
      {search.fehler === "freemail" ? (
        <p role="alert" className={ui.notice}>
          {t("members.freemail", {
            emails: (search.adressen ?? "").split(",").filter(Boolean).join(", "),
          })}
        </p>
      ) : null}
      {search.fehler === "rate" ? (
        <p role="alert" className={ui.notice}>
          {t("members.rateLimit")}
        </p>
      ) : null}
      {search.domain === "an" && workspace.domain ? (
        <p role="status" className={ui.notice}>
          {t("members.domain.enabled", { domain: workspace.domain })}
        </p>
      ) : null}
      {search.domain === "aus" ? (
        <p role="status" className={ui.notice}>
          {t("members.domain.disabled")}
        </p>
      ) : null}
      {search.fehler === "domain-taken" ? (
        <p role="alert" className={ui.notice}>
          {t("members.domain.taken", { domain: shownDomain })}
        </p>
      ) : null}
      {search.fehler === "domain-unverified" ? (
        <p role="alert" className={ui.notice}>
          {t("members.domain.unverified")}
        </p>
      ) : null}
      {search.fehler === "domain-freemail" ? (
        <p role="alert" className={ui.notice}>
          {t("members.domain.freemail", { domain: shownDomain })}
        </p>
      ) : null}
      {search.fehler === "eingabe" ? (
        <p role="alert" className={ui.notice}>
          {t("dashboard.invalid")}
        </p>
      ) : null}

      {isAdmin ? (
        <form action={inviteAction} className={`flex flex-col gap-3 p-6 ${ui.card}`}>
          <input type="hidden" name="workspaceId" value={workspace.id} />
          <label className={ui.label} htmlFor="emails">
            {t("members.inviteLabel")}
          </label>
          <textarea
            id="emails"
            name="emails"
            required
            rows={2}
            placeholder={t("members.invitePlaceholder")}
            className={ui.input}
          />
          <p className="text-xs text-text-muted">{t("members.inviteHint")}</p>
          <div className="flex flex-wrap items-end gap-3">
            <label className={ui.label}>
              {t("members.role")}
              <select name="role" defaultValue="member" className={`mt-1 ${ui.input}`}>
                {roles
                  .filter((r) => r !== "owner")
                  .map((r) => (
                    <option key={r} value={r}>
                      {roleLabel(r)}
                    </option>
                  ))}
              </select>
            </label>
            <button type="submit" className={ui.button}>
              {t("members.invite")}
            </button>
          </div>
        </form>
      ) : null}

      {isAdmin ? (
        <form
          action={setDomainJoinAction}
          aria-labelledby="domain-title"
          className={`flex flex-col gap-3 p-6 ${ui.card}`}
        >
          <h2 id="domain-title" className="text-lg font-semibold">
            {t("members.domain.title")}
          </h2>
          <input type="hidden" name="workspaceId" value={workspace.id} />
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              name="enabled"
              defaultChecked={!!workspace.domain}
              disabled={!canClaim}
              aria-describedby="domain-hint"
              className="size-4"
            />
            <span className="font-medium">
              {t("members.domain.label", { domain: shownDomain })}
            </span>
          </label>
          <p id="domain-hint" className="text-sm text-text-muted">
            {canClaim
              ? t("members.domain.hint", { domain: shownDomain })
              : t("members.domain.freemail", { domain: shownDomain })}
          </p>
          {canClaim ? (
            <div>
              <button type="submit" className={ui.buttonSecondary}>
                {t("members.domain.save")}
              </button>
            </div>
          ) : null}
        </form>
      ) : null}

      <ul className={`divide-y divide-border ${ui.card}`}>
        {members.map((m) => (
          <li key={m.userId} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span className="flex-1">
              <span className="block font-medium">
                {m.name}
                {m.userId === user.id ? (
                  <span className="text-text-muted"> ({t("members.you")})</span>
                ) : null}
              </span>
              <span className="block text-sm text-text-muted">{m.email}</span>
            </span>
            {isAdmin && m.userId !== user.id && (m.role !== "owner" || role === "owner") ? (
              <>
                <form action={changeRoleAction} className="flex gap-2">
                  <input type="hidden" name="workspaceId" value={workspace.id} />
                  <input type="hidden" name="userId" value={m.userId} />
                  <select
                    name="role"
                    defaultValue={m.role}
                    aria-label={`${t("members.changeRole")}: ${m.name}`}
                    className={ui.input}
                  >
                    {roles.map((r) => (
                      <option key={r} value={r}>
                        {roleLabel(r)}
                      </option>
                    ))}
                  </select>
                  <button type="submit" className={ui.buttonSecondary}>
                    {t("dashboard.save")}
                  </button>
                </form>
                <form action={removeMemberAction}>
                  <input type="hidden" name="workspaceId" value={workspace.id} />
                  <input type="hidden" name="userId" value={m.userId} />
                  <button type="submit" className={ui.buttonGhost}>
                    {t("members.remove")}
                  </button>
                </form>
              </>
            ) : (
              <span className="text-sm text-text-muted">{roleLabel(m.role)}</span>
            )}
          </li>
        ))}
      </ul>

      {isAdmin && invitations.length > 0 ? (
        <div className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t("members.open")}</h2>
          <ul className={`divide-y divide-border ${ui.card}`}>
            {invitations.map((inv) => (
              <li key={inv.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="flex-1">
                  <span className="block">{inv.email}</span>
                  <span className="block text-xs text-text-muted">
                    {roleLabel(inv.role)} ·{" "}
                    {t("members.expires", { date: formatDate(inv.expiresAt, locale) })}
                  </span>
                </span>
                <form action={revokeInvitationAction}>
                  <input type="hidden" name="workspaceId" value={workspace.id} />
                  <input type="hidden" name="invitationId" value={inv.id} />
                  <button type="submit" className={ui.buttonGhost}>
                    {t("members.revoke")}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
