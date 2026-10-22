"use client";

import Link from "next/link";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { canEditBoard, TECH_LIMITS, type BoardRole } from "@wytboard/shared";
import { renameBoardInlineAction } from "@/app/(app)/app/b/[id]/actions";
import { ui } from "@/components/ui";
import type { SaveTemplateResult } from "@/app/(app)/app/b/[id]/actions";
import { useT } from "@/i18n/client";
import type { SaveStatus } from "./persistence";
import type { Peer } from "./presence";
import { MermaidDialog } from "./mermaid-dialog";
import type { MermaidImport } from "./mermaid";
import { SaveTemplate } from "./save-template";
import { ShareDialog } from "./share-dialog";
import type { ConnectionStatus } from "./sync-provider";

export type SidePanel = "frames" | "comments" | "versions" | "ai";
const PANEL_LABEL = {
  frames: "board.frames.button",
  comments: "board.comments.button",
  versions: "board.versions.button",
  ai: "board.ai.button",
} as const;

const MAX_AVATARS = 5;
/** Auf dem Handy passen nur wenige Avatare neben Menü und Teilen */
const MAX_AVATARS_MOBILE = 1;
/** Am Handy ausblenden: Diese Knöpfe stehen dort im „Mehr“-Menü */
const DESKTOP_ONLY = "max-md:hidden";
/**
 * Anker für Menüs der Kopfzeile: am Desktop unter dem eigenen Knopf,
 * am Handy unter der ganzen Kopfzeile (die Knöpfe stehen dort im „Mehr“-Menü).
 */
const MENU_ANCHOR = "md:relative";
/** Avatarfarben als feste Klassen, damit Tailwind sie findet (Design-Tokens, Regel 3) */
const AVATAR_BG = [
  "bg-presence-1",
  "bg-presence-2",
  "bg-presence-3",
  "bg-presence-4",
  "bg-presence-5",
  "bg-presence-6",
  "bg-presence-7",
  "bg-presence-8",
];

interface Props {
  boardId: string;
  title: string;
  workspace: { slug: string; name: string } | null;
  role: BoardRole;
  guest: boolean;
  status: SaveStatus;
  connection: ConnectionStatus | null;
  peers: Peer[];
  following: number | null;
  onFollow: (clientId: number | null) => void;
  onRetry: () => void;
  /** Seitenleisten, die diese Person öffnen kann, und die geöffnete */
  panels: readonly SidePanel[];
  panel: SidePanel | null;
  onPanel: (panel: SidePanel) => void;
  /** Gesetzt, wenn die Person Vorlagen anlegen darf (Workspace-Mitglied) */
  onSaveTemplate?: (title: string) => Promise<SaveTemplateResult>;
  /** Gesetzt, wenn die Person bearbeiten darf: Mermaid-Text als Formen einfügen */
  onImportMermaid?: (source: string) => MermaidImport;
  onImportBackup?: (file: File) => Promise<string | null>;
  /** Inhalt des Export-Menüs (fehlt im Benchmark) */
  exportMenu?: (onClose: () => void) => ReactNode;
  /** Gesetzt, wenn die Person moderieren darf: Inhalt des Workshop-Menüs */
  workshop?: (onClose: () => void) => ReactNode;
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

/** Kopfzeile: Zurück, Titel, Verbindungs-/Speicherstatus, Personen auf dem Board, Teilen. */
export function Topbar(props: Props) {
  const t = useT();
  const { boardId, title, workspace, role, guest, status, connection, peers, following } = props;
  const canRename = canEditBoard(role) && !guest;
  const [value, setValue] = useState(title);
  const [saved, setSaved] = useState(title);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [workshopOpen, setWorkshopOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [error, setError] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  // Eine Person kann mehrere Tabs offen haben – je Nutzer ein Avatar
  const unique = peers.filter((p, i) => peers.findIndex((q) => q.user.id === p.user.id) === i);
  const shown = unique.slice(0, MAX_AVATARS);
  const hiddenMobile = unique.length - MAX_AVATARS_MOBILE;
  const followed = peers.find((p) => p.clientId === following);

  /** Einträge des „Mehr“-Menüs am Handy: dieselben Knöpfe wie am Desktop */
  const moreItems: MoreItem[] = [
    ...props.panels.map((name) => ({
      label: t(PANEL_LABEL[name]),
      pressed: props.panel === name,
      onSelect: () => props.onPanel(name),
    })),
    ...(props.workshop
      ? [{ label: t("board.workshop.button"), onSelect: () => setWorkshopOpen(true) }]
      : []),
    ...(props.exportMenu
      ? [{ label: t("board.export.button"), onSelect: () => setExportOpen(true) }]
      : []),
    ...(props.onImportMermaid
      ? [{ label: t("board.mermaid.button"), onSelect: () => setImportOpen(true) }]
      : []),
    ...(props.onSaveTemplate
      ? [{ label: t("board.template.button"), onSelect: () => setTemplateOpen(true) }]
      : []),
  ];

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

  const showError = status === "error" && connection !== "connected";
  const statusText = connection ? t(`board.connection.${connection}`) : null;

  return (
    <header className="relative z-20 flex items-center gap-2 border-b border-border bg-surface px-2 py-2 md:gap-3 md:px-4">
      {workspace ? (
        <Link href={`/w/${workspace.slug}`} className={`${ui.buttonGhost} shrink-0`}>
          ← <span className="max-md:sr-only">{t("board.backToDashboard")}</span>
        </Link>
      ) : (
        <span className="px-2 font-semibold">wytboard</span>
      )}
      <h1 className="min-w-12 max-md:flex-1 md:min-w-0">
        {canRename ? (
          <input
            aria-label={t("board.title.label")}
            className="w-full max-w-full truncate md:w-64 rounded-ui border border-transparent bg-transparent px-2 py-1 font-medium hover:border-border focus:border-border focus:outline-2 focus:outline-brand"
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
          <span className="block truncate px-2 font-medium">{saved}</span>
        )}
      </h1>
      {workspace && (
        <span className="hidden text-sm text-text-muted sm:inline">{workspace.name}</span>
      )}
      {error && (
        <span role="alert" className="text-sm text-text-muted">
          {t("board.title.error")}
        </span>
      )}

      <div className="ml-auto flex shrink-0 items-center gap-2 md:gap-3">
        {followed && (
          <span className="flex items-center gap-2 text-sm">
            <span className={DESKTOP_ONLY}>
              {t("board.people.following", { name: followed.user.name })}
            </span>
            <button type="button" className={ui.buttonGhost} onClick={() => props.onFollow(null)}>
              {t("board.people.stopFollow")}
            </button>
          </span>
        )}
        {props.panels.map((name) => (
          <button
            key={name}
            type="button"
            className={`${ui.buttonGhost} ${DESKTOP_ONLY}`}
            aria-pressed={props.panel === name}
            onClick={() => props.onPanel(name)}
          >
            {t(PANEL_LABEL[name])}
          </button>
        ))}
        <span
          role="status"
          // Am Handy nur Fehler sichtbar; der Status bleibt für Screenreader
          className={`text-sm text-text-muted ${showError ? "" : "max-md:sr-only"}`}
          data-connection={connection ?? "none"}
          data-save-status={status}
        >
          {showError ? (
            <>
              {t("board.save.error")}{" "}
              <button type="button" className="underline" onClick={props.onRetry}>
                {t("board.save.retry")}
              </button>
            </>
          ) : (
            statusText
          )}
        </span>
        {shown.length > 0 && (
          <ul aria-label={t("board.people.label")} className="flex -space-x-2">
            {shown.map((p, i) => (
              <li key={p.user.id} className={i >= MAX_AVATARS_MOBILE ? DESKTOP_ONLY : undefined}>
                <button
                  type="button"
                  className={`inline-flex size-8 items-center justify-center rounded-full border-2 border-surface text-xs font-medium text-presence-text ${AVATAR_BG[(p.user.color - 1) % AVATAR_BG.length]} ${following === p.clientId ? "ring-2 ring-brand" : ""}`}
                  aria-label={t("board.people.follow", { name: p.user.name })}
                  aria-pressed={following === p.clientId}
                  title={t("board.people.follow", { name: p.user.name })}
                  onClick={() => props.onFollow(following === p.clientId ? null : p.clientId)}
                >
                  {initials(p.user.name)}
                </button>
              </li>
            ))}
            {hiddenMobile > 0 && (
              <li className="inline-flex size-8 items-center justify-center rounded-full border-2 border-surface bg-surface-muted text-xs md:hidden">
                {t("board.people.more", { n: hiddenMobile })}
              </li>
            )}
            {unique.length > MAX_AVATARS && (
              <li className="inline-flex size-8 items-center justify-center rounded-full border-2 border-surface bg-surface-muted text-xs max-md:hidden">
                {t("board.people.more", { n: unique.length - MAX_AVATARS })}
              </li>
            )}
          </ul>
        )}
        {props.workshop && (
          <div className={MENU_ANCHOR}>
            <button
              type="button"
              className={`${ui.buttonGhost} ${DESKTOP_ONLY}`}
              aria-expanded={workshopOpen}
              onClick={() => setWorkshopOpen((open) => !open)}
            >
              {t("board.workshop.button")}
            </button>
            {workshopOpen && props.workshop(() => setWorkshopOpen(false))}
          </div>
        )}
        {props.exportMenu && (
          <div className={MENU_ANCHOR}>
            <button
              type="button"
              className={`${ui.buttonGhost} ${DESKTOP_ONLY}`}
              aria-expanded={exportOpen}
              onClick={() => setExportOpen((open) => !open)}
            >
              {t("board.export.button")}
            </button>
            {exportOpen && props.exportMenu(() => setExportOpen(false))}
          </div>
        )}
        {props.onImportMermaid && (
          <div className={MENU_ANCHOR}>
            <button
              type="button"
              className={`${ui.buttonGhost} ${DESKTOP_ONLY}`}
              aria-expanded={importOpen}
              title={t("board.mermaid.buttonHint")}
              onClick={() => setImportOpen((open) => !open)}
            >
              {t("board.mermaid.button")}
            </button>
            {importOpen && (
              <MermaidDialog
                onImport={props.onImportMermaid}
                onImportBackup={props.onImportBackup}
                onClose={() => setImportOpen(false)}
              />
            )}
          </div>
        )}
        {props.onSaveTemplate && (
          <div className={MENU_ANCHOR}>
            <button
              type="button"
              className={`${ui.buttonGhost} ${DESKTOP_ONLY}`}
              aria-expanded={templateOpen}
              onClick={() => setTemplateOpen((open) => !open)}
            >
              {t("board.template.button")}
            </button>
            {templateOpen && (
              <SaveTemplate
                title={saved}
                onSave={props.onSaveTemplate}
                onClose={() => setTemplateOpen(false)}
              />
            )}
          </div>
        )}
        {moreItems.length > 0 && (
          <div className="md:hidden">
            <button
              type="button"
              className={ui.buttonGhost}
              aria-label={t("board.more")}
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((open) => !open)}
            >
              ⋯
            </button>
            {moreOpen && <MoreMenu items={moreItems} onClose={() => setMoreOpen(false)} />}
          </div>
        )}
        {!guest && (
          <div className={MENU_ANCHOR}>
            <button
              type="button"
              className={`${ui.button} max-md:px-3`}
              aria-expanded={shareOpen}
              onClick={() => setShareOpen((open) => !open)}
            >
              {t("board.share.button")}
            </button>
            {shareOpen && <ShareDialog boardId={boardId} onClose={() => setShareOpen(false)} />}
          </div>
        )}
      </div>
    </header>
  );
}

interface MoreItem {
  label: string;
  /** Gesetzt bei Seitenleisten: gerade geöffnet */
  pressed?: boolean;
  onSelect: () => void;
}

/** „Mehr“-Menü am Handy: Seitenleisten und Menüs, die am Desktop als Knöpfe stehen. */
function MoreMenu({ items, onClose }: { items: MoreItem[]; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <ul
      className={`${ui.card} absolute top-full right-2 z-30 mt-2 flex w-56 max-w-[calc(100vw-1rem)] flex-col p-1 text-sm`}
    >
      {items.map((item) => (
        <li key={item.label}>
          <button
            type="button"
            className="flex w-full items-center justify-between rounded-ui px-3 py-2 text-left text-text hover:bg-surface-muted"
            aria-pressed={item.pressed}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
          >
            {item.label}
            {item.pressed && <span aria-hidden="true">✓</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
