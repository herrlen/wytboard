"use client";

import type { Editor } from "@wytboard/canvas";
import { mentionText } from "@wytboard/shared";
import { useT } from "@/i18n/client";
import { panel } from "../toolbar";
import type { Thread } from "./comments-client";
import { threadPosition } from "./comment-layer";

interface Props {
  editor: Editor;
  threads: Thread[];
  canComment: boolean;
  showResolved: boolean;
  onShowResolved: (resolved: boolean) => void;
  placing: boolean;
  onTogglePlacing: () => void;
  onOpen: (id: string) => void;
  onClose: () => void;
}

/** Seitenleiste „Kommentare“: offene bzw. aufgelöste Threads, Klick springt hin und öffnet. */
export function CommentsPanel(props: Props) {
  const t = useT();
  const list = props.threads.filter((th) => !!th.root.resolvedAt === props.showResolved);
  const tab = (resolved: boolean) => (
    <button
      type="button"
      role="tab"
      aria-selected={props.showResolved === resolved}
      className={`flex-1 border-b-2 px-2 py-1.5 text-sm ${props.showResolved === resolved ? "border-brand font-medium" : "border-transparent text-text-muted"}`}
      onClick={() => props.onShowResolved(resolved)}
    >
      {resolved ? t("board.comments.resolved") : t("board.comments.open")} (
      {props.threads.filter((th) => !!th.root.resolvedAt === resolved).length})
    </button>
  );

  return (
    <aside
      aria-label={t("board.comments.label")}
      className={`${panel} absolute top-3 right-3 z-10 max-h-[calc(100%-6rem)] w-72 flex-col overflow-hidden p-0`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h2 className="text-sm font-medium">{t("board.comments.title")}</h2>
        {props.canComment && (
          <button
            type="button"
            aria-pressed={props.placing}
            className="ml-auto rounded-ui px-2 py-0.5 text-sm text-brand hover:bg-surface-muted aria-pressed:bg-brand aria-pressed:text-brand-contrast"
            title="C"
            onClick={props.onTogglePlacing}
          >
            + {t("board.comments.tool")}
          </button>
        )}
        <button
          type="button"
          className="rounded-ui px-2 text-text-muted hover:bg-surface-muted"
          aria-label={t("board.comments.close")}
          onClick={props.onClose}
        >
          ×
        </button>
      </div>
      <div role="tablist" className="flex">
        {tab(false)}
        {tab(true)}
      </div>
      {!props.canComment && (
        <p className="px-3 pt-2 text-xs text-text-muted">{t("board.comments.noPermission")}</p>
      )}
      {list.length === 0 ? (
        <p className="px-3 py-4 text-sm text-text-muted">
          {props.showResolved ? t("board.comments.emptyResolved") : t("board.comments.empty")}
        </p>
      ) : (
        <ol className="overflow-y-auto py-1">
          {list.map((th) => (
            <li key={th.root.id}>
              <button
                type="button"
                className="flex w-full flex-col gap-0.5 px-3 py-2 text-left hover:bg-surface-muted"
                onClick={() => {
                  const p = threadPosition(props.editor, th.root);
                  const view = props.editor.getView();
                  props.editor.followView({ x: p.x, y: p.y, z: Math.max(view.z, 0.75) });
                  props.onOpen(th.root.id);
                }}
              >
                <span className="text-xs text-text-muted">
                  <span className="font-medium text-text">{th.root.authorName}</span>
                  {th.replies.length > 0 &&
                    ` · ${th.replies.length === 1 ? t("board.comments.oneReply") : t("board.comments.replies", { n: th.replies.length })}`}
                </span>
                <span className="line-clamp-2 text-sm">{mentionText(th.root.body)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}
