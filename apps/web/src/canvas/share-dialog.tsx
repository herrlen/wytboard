"use client";

import { useEffect, useState, useTransition } from "react";
import { SHARE_LINK_ROLES, type BoardRole, type ShareLinkRole } from "@wytboard/shared";
import {
  createShareLinkAction,
  loadShareStateAction,
  revokeShareLinkAction,
  setBoardRoleAction,
  type ShareState,
} from "@/app/(app)/app/b/[id]/actions";
import { ui } from "@/components/ui";
import { useT } from "@/i18n/client";
import { trackEvent } from "@/lib/analytics";

const BOARD_ROLES_ORDER: BoardRole[] = ["owner", "editor", "commenter", "viewer"];
const DEFAULT_ROLE = { owner: "owner", admin: "owner", member: "editor", guest: "viewer" } as const;

interface Props {
  boardId: string;
  onClose: () => void;
}

/** Teilen-Dialog: Board-Rollen der Workspace-Mitglieder und Share-Links für Gäste. */
export function ShareDialog({ boardId, onClose }: Props) {
  const t = useT();
  const [state, setState] = useState<ShareState | null>(null);
  const [error, setError] = useState(false);
  const [newRole, setNewRole] = useState<ShareLinkRole>("viewer");
  const [copied, setCopied] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    void loadShareStateAction(boardId).then((s) => {
      if (!active) return;
      if (s) setState(s);
      else setError(true);
    });
    return () => {
      active = false;
    };
  }, [boardId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const run = (action: () => Promise<ShareState | null>) =>
    startTransition(async () => {
      const next = await action();
      if (next) {
        setState(next);
        setError(false);
      } else setError(true);
    });

  const copy = async (id: string, url: string) => {
    await navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(id);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-title"
      className={`${ui.card} absolute top-full right-2 z-30 md:right-0 mt-2 w-[min(28rem,calc(100vw-2rem))] p-4 text-sm`}
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 id="share-title" className="font-medium">
          {t("board.share.title")}
        </h2>
        <button type="button" className={ui.buttonGhost} onClick={onClose}>
          {t("board.share.close")}
        </button>
      </div>
      {error && (
        <p role="alert" className={`${ui.notice} mb-3`}>
          {t("board.share.error")}
        </p>
      )}
      {!state ? (
        !error && <p role="status">{t("board.share.loading")}</p>
      ) : (
        <div className="flex flex-col gap-5">
          <section>
            <h3 className={ui.label}>{t("board.share.links")}</h3>
            {state.canShare ? (
              <>
                <div className="mt-2 flex gap-2">
                  <label className="sr-only" htmlFor="share-new-role">
                    {t("board.share.linkRole")}
                  </label>
                  <select
                    id="share-new-role"
                    className={ui.input}
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as ShareLinkRole)}
                  >
                    {SHARE_LINK_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {t(`board.share.roles.${r}`)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className={`${ui.button} shrink-0`}
                    disabled={pending}
                    onClick={() =>
                      run(async () => {
                        const next = await createShareLinkAction(boardId, newRole);
                        if (next) trackEvent("Board", "Shared");
                        return next;
                      })
                    }
                  >
                    {t("board.share.create")}
                  </button>
                </div>
                {newRole === "commenter" && (
                  <p className="mt-1 text-xs text-text-muted">{t("board.share.commenterNote")}</p>
                )}
                {state.links.length === 0 ? (
                  <p className="mt-2 text-text-muted">{t("board.share.noLinks")}</p>
                ) : (
                  <ul className="mt-2 flex flex-col gap-2">
                    {state.links.map((link) => {
                      const label = t("board.share.linkLabel", {
                        role: t(`board.share.roles.${link.role}`),
                      });
                      return (
                        <li key={link.id} className="flex items-center gap-2">
                          <input
                            readOnly
                            aria-label={label}
                            className={`${ui.input} min-w-0 text-xs`}
                            value={link.url}
                            onFocus={(e) => e.currentTarget.select()}
                          />
                          <span className="shrink-0 text-xs text-text-muted">
                            {t(`board.share.roles.${link.role}`)}
                          </span>
                          <button
                            type="button"
                            className={ui.buttonGhost}
                            onClick={() => void copy(link.id, link.url)}
                          >
                            {copied === link.id ? t("board.share.copied") : t("board.share.copy")}
                          </button>
                          <button
                            type="button"
                            className={ui.buttonGhost}
                            disabled={pending}
                            onClick={() => run(() => revokeShareLinkAction(boardId, link.id))}
                          >
                            {t("board.share.revoke")}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            ) : (
              <p className="mt-2 text-text-muted">{t("board.share.viewOnly")}</p>
            )}
          </section>

          <section>
            <h3 className={ui.label}>{t("board.share.people")}</h3>
            <ul className="mt-2 flex flex-col gap-2">
              {state.people.map((p) => {
                const fixed =
                  !state.canManagePeople || p.self || DEFAULT_ROLE[p.workspaceRole] === "owner";
                const defaultLabel = t("board.share.roleDefault", {
                  role: t(`board.share.roles.${DEFAULT_ROLE[p.workspaceRole]}`),
                });
                return (
                  <li key={p.userId} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate">
                      {p.name}
                      {p.self && <span className="text-text-muted"> ({t("board.share.you")})</span>}
                    </span>
                    {fixed ? (
                      <span className="text-text-muted">{t(`board.share.roles.${p.role}`)}</span>
                    ) : (
                      <select
                        aria-label={t("board.share.roleFor", { name: p.name })}
                        className={`${ui.input} w-auto`}
                        value={p.custom ? p.role : "default"}
                        disabled={pending}
                        onChange={(e) =>
                          run(() =>
                            setBoardRoleAction(
                              boardId,
                              p.userId,
                              e.target.value as BoardRole | "default",
                            ),
                          )
                        }
                      >
                        <option value="default">{defaultLabel}</option>
                        {BOARD_ROLES_ORDER.filter((r) => r !== "owner").map((r) => (
                          <option key={r} value={r}>
                            {t(`board.share.roles.${r}`)}
                          </option>
                        ))}
                      </select>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
