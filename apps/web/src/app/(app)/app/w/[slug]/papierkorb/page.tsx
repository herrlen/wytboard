import { listBoards } from "@wytboard/db";
import { hasWorkspaceRole, PLAN_LIMITS } from "@wytboard/shared";
import { getLocale, getT } from "@/i18n/server";
import { requireMember } from "@/lib/authz";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { ui } from "@/components/ui";
import { deleteBoardForeverAction, restoreBoardAction } from "../actions";

export default async function TrashPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ fehler?: string }>;
}) {
  const t = await getT();
  const locale = await getLocale();
  const { slug } = await params;
  const { fehler } = await searchParams;
  const { user, workspace, role } = await requireMember({ slug });
  const canEdit = hasWorkspaceRole(role, "member");
  const boards = await listBoards(db, workspace.id, user.id, { trash: true });
  const back = `/w/${workspace.slug}/papierkorb`;
  const max = PLAN_LIMITS[workspace.plan].editableBoards;

  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("trash.title")}</h1>
        <p className="mt-1 text-sm text-text-muted">{t("trash.hint")}</p>
      </div>
      {fehler === "limit" && max !== null ? (
        <p role="alert" className={ui.notice}>
          {t("dashboard.limitReached", { max })}
        </p>
      ) : null}
      {fehler === "rechte" ? (
        <p role="alert" className={ui.notice}>
          {t("dashboard.forbidden")}
        </p>
      ) : null}
      {boards.length === 0 ? (
        <p className="py-12 text-center text-text-muted">{t("trash.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {boards.map((b) => (
            <li key={b.id} className={`flex flex-wrap items-center gap-4 p-3 ${ui.card}`}>
              <span className="flex-1">
                <span className="block font-medium">{b.title}</span>
                {b.deletedAt ? (
                  <span className="block text-xs text-text-muted">
                    {t("trash.deletedAt", { date: formatDate(b.deletedAt, locale) })}
                  </span>
                ) : null}
              </span>
              {canEdit ? (
                <>
                  <form action={restoreBoardAction}>
                    <input type="hidden" name="workspaceId" value={workspace.id} />
                    <input type="hidden" name="boardId" value={b.id} />
                    <input type="hidden" name="back" value={back} />
                    <button type="submit" className={ui.buttonSecondary}>
                      {t("trash.restore")}
                    </button>
                  </form>
                  <form action={deleteBoardForeverAction}>
                    <input type="hidden" name="workspaceId" value={workspace.id} />
                    <input type="hidden" name="boardId" value={b.id} />
                    <input type="hidden" name="back" value={back} />
                    <button type="submit" className={ui.buttonGhost}>
                      {t("trash.deleteForever")}
                    </button>
                  </form>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
