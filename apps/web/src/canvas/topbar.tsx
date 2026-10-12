"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { TECH_LIMITS } from "@wytboard/shared";
import { renameBoardInlineAction } from "@/app/(app)/app/b/[id]/actions";
import { ui } from "@/components/ui";
import { t } from "@/i18n";
import type { SaveStatus } from "./persistence";

interface Props {
  boardId: string;
  title: string;
  workspace: { slug: string; name: string };
  userName: string;
  canEdit: boolean;
  status: SaveStatus;
  onRetry: () => void;
}

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?"
  );
}

/** Kopfzeile: Zurück, Titel (umbenennbar), Speicherstatus, Präsenz-Platzhalter, Teilen. */
export function Topbar({ boardId, title, workspace, userName, canEdit, status, onRetry }: Props) {
  const [value, setValue] = useState(title);
  const [saved, setSaved] = useState(title);
  const [error, setError] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const commit = () => {
    const next = value.trim();
    if (!next || next === saved) {
      setValue(saved);
      return;
    }
    startTransition(async () => {
      const res = await renameBoardInlineAction(boardId, next);
      if (res.ok) {
        setSaved(res.title);
        setValue(res.title);
        setError(false);
      } else {
        setValue(saved);
        setError(true);
      }
    });
  };

  return (
    <header className="relative z-20 flex items-center gap-3 border-b border-border bg-surface px-4 py-2">
      <Link href={`/w/${workspace.slug}`} className={ui.buttonGhost}>
        ← {t("board.backToDashboard")}
      </Link>
      <h1 className="min-w-0">
        {canEdit ? (
          <input
            aria-label={t("board.title.label")}
            className="w-64 max-w-full truncate rounded-ui border border-transparent bg-transparent px-2 py-1 font-medium hover:border-border focus:border-border focus:outline-2 focus:outline-brand"
            value={value}
            maxLength={TECH_LIMITS.boardTitleMaxLength}
            disabled={pending}
            onChange={(e) => setValue(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                setValue(saved);
                e.currentTarget.blur();
              }
            }}
          />
        ) : (
          <span className="px-2 font-medium">{saved}</span>
        )}
      </h1>
      <span className="hidden text-sm text-text-muted sm:inline">{workspace.name}</span>
      {error && (
        <span role="alert" className="text-sm text-text-muted">
          {t("board.title.error")}
        </span>
      )}

      <div className="ml-auto flex items-center gap-3">
        {canEdit && (
          <span role="status" className="text-sm text-text-muted" data-save-status={status}>
            {status === "error" ? (
              <>
                {t("board.save.error")}{" "}
                <button type="button" className="underline" onClick={onRetry}>
                  {t("board.save.retry")}
                </button>
              </>
            ) : (
              t(`board.save.${status}`)
            )}
          </span>
        )}
        <span
          className="inline-flex size-8 items-center justify-center rounded-full bg-brand text-xs font-medium text-brand-contrast"
          title={`${t("board.presence")}: ${userName}`}
          aria-label={`${t("board.presence")}: ${userName}`}
        >
          {initials(userName)}
        </span>
        <div className="relative">
          <button
            type="button"
            className={ui.button}
            aria-expanded={shareOpen}
            onClick={() => setShareOpen((open) => !open)}
          >
            {t("board.share.button")}
          </button>
          {shareOpen && (
            <p
              role="dialog"
              aria-label={t("board.share.button")}
              className={`${ui.card} absolute top-full right-0 mt-2 w-72 p-4 text-sm`}
            >
              {t("board.share.soon")}
            </p>
          )}
        </div>
      </div>
    </header>
  );
}
