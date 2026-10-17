import Link from "next/link";
import { countActiveBoards, listBoards, listFolders, listTemplates } from "@wytboard/db";
import { hasWorkspaceRole, PLAN_LIMITS, TECH_LIMITS } from "@wytboard/shared";
import { getT } from "@/i18n/server";
import { requireMember } from "@/lib/authz";
import { db } from "@/lib/db";
import { ui } from "@/components/ui";
import { createFolderAction, deleteFolderAction, renameFolderAction } from "./actions";
import { BoardCard } from "./board-card";
import { findTemplate } from "@wytboard/templates";
import { NewBoard } from "./new-board";

type Search = {
  q?: string;
  ordner?: string;
  favoriten?: string;
  ansicht?: string;
  fehler?: string;
  /** Vorausgewählte Startvorlage (Einstieg „Vorlage verwenden“ von wytboard.com) */
  vorlage?: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Dashboard({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Search>;
}) {
  const t = await getT();
  const { slug } = await params;
  const search = await searchParams;
  const { user, workspace, role } = await requireMember({ slug });
  const canEdit = hasWorkspaceRole(role, "member");

  const q = search.q?.trim().slice(0, 100) || undefined;
  const folderId = search.ordner && UUID.test(search.ordner) ? search.ordner : undefined;
  const favoritesOnly = search.favoriten === "1";
  const layout = search.ansicht === "liste" ? "list" : "grid";

  const [boards, folders, used, templates] = await Promise.all([
    listBoards(db, workspace.id, user.id, { search: q, folderId, favoritesOnly }),
    listFolders(db, workspace.id),
    countActiveBoards(db, workspace.id),
    canEdit ? listTemplates(db, workspace.id) : [],
  ]);
  const max = PLAN_LIMITS[workspace.plan].editableBoards;
  const activeFolder = folders.find((f) => f.id === folderId);

  const base = `/w/${workspace.slug}`;
  const query = (patch: Partial<Search>) => {
    const p = new URLSearchParams();
    const next = {
      q,
      ordner: folderId,
      favoriten: favoritesOnly ? "1" : undefined,
      ansicht: search.ansicht,
      ...patch,
    };
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };
  const back = query({});

  const navLink = (active: boolean) =>
    `block rounded-ui px-3 py-2 text-sm ${active ? "bg-surface-raised font-medium shadow-soft" : "text-text-muted hover:bg-surface-raised"}`;

  return (
    <div className="grid gap-8 md:grid-cols-[14rem_1fr]">
      <aside className="flex flex-col gap-6">
        <nav className="flex flex-col gap-1">
          <Link href={base} className={navLink(!folderId && !favoritesOnly)}>
            {t("dashboard.allBoards")}
          </Link>
          <Link href={`${base}?favoriten=1`} className={navLink(favoritesOnly)}>
            ★ {t("dashboard.favorites")}
          </Link>
        </nav>
        <div>
          <h2 className="px-3 text-xs font-semibold uppercase tracking-wide text-text-muted">
            {t("dashboard.folders")}
          </h2>
          <ul className="mt-2 flex flex-col gap-1">
            {folders.map((f) => (
              <li key={f.id}>
                <Link href={`${base}?ordner=${f.id}`} className={navLink(f.id === folderId)}>
                  {f.name}
                </Link>
              </li>
            ))}
          </ul>
          {canEdit ? (
            <form action={createFolderAction} className="mt-2 flex gap-2 px-1">
              <input type="hidden" name="workspaceId" value={workspace.id} />
              <input type="hidden" name="back" value={back} />
              <input
                name="name"
                required
                maxLength={TECH_LIMITS.folderNameMaxLength}
                placeholder={t("dashboard.newFolderPlaceholder")}
                aria-label={t("dashboard.newFolder")}
                className={`text-sm ${ui.input}`}
              />
              <button
                type="submit"
                className={ui.buttonGhost}
                aria-label={t("dashboard.newFolder")}
              >
                +
              </button>
            </form>
          ) : null}
        </div>
      </aside>

      <section className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">
            {activeFolder?.name ??
              (favoritesOnly ? t("dashboard.favorites") : t("dashboard.allBoards"))}
          </h1>
          {max !== null ? (
            <span className="text-sm text-text-muted">
              {t("dashboard.boardsUsed", { used, max })}
            </span>
          ) : null}
          <form action={base} className="ml-auto flex gap-2" role="search">
            {folderId ? <input type="hidden" name="ordner" value={folderId} /> : null}
            {favoritesOnly ? <input type="hidden" name="favoriten" value="1" /> : null}
            {search.ansicht ? <input type="hidden" name="ansicht" value={search.ansicht} /> : null}
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder={t("dashboard.search")}
              aria-label={t("dashboard.search")}
              className={`w-56 ${ui.input}`}
            />
          </form>
          <div className="flex gap-1" role="group">
            <Link
              href={query({ ansicht: undefined })}
              className={ui.buttonGhost}
              aria-current={layout === "grid"}
            >
              {t("dashboard.grid")}
            </Link>
            <Link
              href={query({ ansicht: "liste" })}
              className={ui.buttonGhost}
              aria-current={layout === "list"}
            >
              {t("dashboard.list")}
            </Link>
          </div>
        </div>

        {search.fehler === "limit" && max !== null ? (
          <p role="alert" className={ui.notice}>
            {t("dashboard.limitReached", { max })}
          </p>
        ) : null}
        {search.fehler === "eingabe" ? (
          <p role="alert" className={ui.notice}>
            {t("dashboard.invalid")}
          </p>
        ) : null}
        {search.fehler === "rechte" ? (
          <p role="alert" className={ui.notice}>
            {t("dashboard.forbidden")}
          </p>
        ) : null}
        {!canEdit ? <p className={ui.notice}>{t("dashboard.readOnly")}</p> : null}

        {canEdit ? (
          <NewBoard
            workspaceId={workspace.id}
            initialTemplate={
              search.vorlage && findTemplate(search.vorlage) ? search.vorlage : undefined
            }
            back={back}
            folderId={folderId}
            own={templates.map((tpl) => ({
              id: tpl.id,
              title: tpl.title,
              thumbnailUrl: tpl.thumbnailUrl,
            }))}
          />
        ) : null}

        {boards.length === 0 ? (
          <p className="py-12 text-center text-text-muted">
            {q
              ? t("dashboard.emptySearch", { q })
              : favoritesOnly
                ? t("dashboard.emptyFavorites")
                : t("dashboard.empty")}
          </p>
        ) : (
          <ul
            className={
              layout === "grid" ? "grid gap-4 sm:grid-cols-2 lg:grid-cols-3" : "flex flex-col gap-2"
            }
          >
            {boards.map((b) => (
              <BoardCard
                key={b.id}
                board={b}
                workspaceId={workspace.id}
                folders={folders}
                back={back}
                canEdit={canEdit}
                layout={layout}
              />
            ))}
          </ul>
        )}

        {activeFolder && canEdit ? (
          <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-border pt-6">
            <form action={renameFolderAction} className="flex gap-2">
              <input type="hidden" name="workspaceId" value={workspace.id} />
              <input type="hidden" name="folderId" value={activeFolder.id} />
              <input type="hidden" name="back" value={back} />
              <input
                name="name"
                defaultValue={activeFolder.name}
                required
                maxLength={TECH_LIMITS.folderNameMaxLength}
                aria-label={t("dashboard.rename")}
                className={ui.input}
              />
              <button type="submit" className={ui.buttonSecondary}>
                {t("dashboard.rename")}
              </button>
            </form>
            <form action={deleteFolderAction}>
              <input type="hidden" name="workspaceId" value={workspace.id} />
              <input type="hidden" name="folderId" value={activeFolder.id} />
              <button
                type="submit"
                className={ui.buttonSecondary}
                title={t("dashboard.deleteFolderHint")}
              >
                {t("dashboard.deleteFolder")}
              </button>
            </form>
          </div>
        ) : null}
      </section>
    </div>
  );
}
