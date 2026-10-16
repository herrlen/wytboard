import Link from "next/link";
import type { BoardListItem } from "@wytboard/db";
import { getLocale, getT } from "@/i18n/server";
import { formatDate } from "@/lib/format";
import { ui } from "@/components/ui";
import {
  moveBoardAction,
  renameBoardAction,
  toggleFavoriteAction,
  trashBoardAction,
} from "./actions";

interface Props {
  board: BoardListItem;
  workspaceId: string;
  folders: { id: string; name: string }[];
  back: string;
  canEdit: boolean;
  layout: "grid" | "list";
}

const STICKY_COLORS = [
  "bg-sticky-yellow",
  "bg-sticky-pink",
  "bg-sticky-blue",
  "bg-sticky-green",
  "bg-sticky-violet",
  "bg-sticky-orange",
];

/** Farbe aus der Board-ID, damit Kacheln ohne Vorschaubild unterscheidbar sind. */
function colorFor(id: string): string {
  const n = parseInt(id.replace(/-/g, "").slice(-4), 16);
  return STICKY_COLORS[n % STICKY_COLORS.length]!;
}

export async function BoardCard({ board, workspaceId, folders, back, canEdit, layout }: Props) {
  const t = await getT();
  const locale = await getLocale();
  const hidden = (
    <>
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="boardId" value={board.id} />
      <input type="hidden" name="back" value={back} />
    </>
  );

  return (
    <li
      className={`group relative ${ui.card} ${layout === "list" ? "flex items-center gap-4 p-3" : "flex flex-col"}`}
    >
      <Link
        href={`/b/${board.id}`}
        className={layout === "list" ? "flex flex-1 items-center gap-4" : "flex flex-col"}
      >
        {board.thumbnailUrl ? (
          // Vorschaubild vom eigenen Server, private Route – next/image bringt hier nichts
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={board.thumbnailUrl}
            alt=""
            loading="lazy"
            className={`bg-surface-muted object-contain ${layout === "list" ? "size-10 rounded-ui" : "h-32 w-full rounded-t-ui"}`}
          />
        ) : (
          <span
            aria-hidden="true"
            className={`${colorFor(board.id)} ${layout === "list" ? "size-10 rounded-ui" : "h-32 rounded-t-ui"}`}
          />
        )}
        <span className={layout === "list" ? "" : "px-4 pt-3"}>
          <span className="block font-medium">{board.title}</span>
          <span className="block text-xs text-text-muted">
            {t("dashboard.updated", { date: formatDate(board.updatedAt, locale) })}
          </span>
        </span>
      </Link>
      <div className={`flex items-center gap-1 ${layout === "list" ? "" : "px-2 pb-2 pt-1"}`}>
        <form action={toggleFavoriteAction}>
          {hidden}
          <input type="hidden" name="favorite" value={board.favorite ? "0" : "1"} />
          <button
            type="submit"
            className={ui.buttonGhost}
            aria-label={board.favorite ? t("dashboard.favoriteRemove") : t("dashboard.favoriteAdd")}
            aria-pressed={board.favorite}
          >
            <span aria-hidden="true" className={board.favorite ? "text-brand" : ""}>
              {board.favorite ? "★" : "☆"}
            </span>
          </button>
        </form>
        {canEdit ? (
          <details className="relative ml-auto">
            <summary className={`cursor-pointer list-none ${ui.buttonGhost}`}>
              <span aria-hidden="true">⋯</span>
              <span className="sr-only">
                {t("dashboard.actions")}: {board.title}
              </span>
            </summary>
            <div className={`absolute right-0 z-10 mt-2 flex w-64 flex-col gap-3 p-3 ${ui.card}`}>
              <form action={renameBoardAction} className="flex flex-col gap-2">
                {hidden}
                <label className={ui.label}>
                  {t("dashboard.rename")}
                  <input
                    name="title"
                    defaultValue={board.title}
                    required
                    maxLength={120}
                    className={`mt-1 ${ui.input}`}
                  />
                </label>
                <button type="submit" className={ui.buttonSecondary}>
                  {t("dashboard.save")}
                </button>
              </form>
              <form action={moveBoardAction} className="flex flex-col gap-2">
                {hidden}
                <label className={ui.label}>
                  {t("dashboard.moveTo")}
                  <select
                    name="folderId"
                    defaultValue={board.folderId ?? ""}
                    className={`mt-1 ${ui.input}`}
                  >
                    <option value="">{t("dashboard.noFolder")}</option>
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="submit" className={ui.buttonSecondary}>
                  {t("dashboard.move")}
                </button>
              </form>
              <form action={trashBoardAction}>
                {hidden}
                <button type="submit" className={`w-full ${ui.buttonSecondary}`}>
                  {t("dashboard.toTrash")}
                </button>
              </form>
            </div>
          </details>
        ) : null}
      </div>
    </li>
  );
}
