"use client";

import { encodeChanges, renderShapesPreview, shapesFromState, type Editor } from "@wytboard/canvas";
import { TECH_LIMITS } from "@wytboard/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { ui } from "@/components/ui";
import { useLocale, useT } from "@/i18n/client";
import { formatDateTime } from "@/lib/format";
import type { SessionClient } from "./session";
import { readCanvasTheme } from "./theme";
import { panel } from "./toolbar";

/** Speicher-Kontingent des Workspaces erreicht (507) */
class QuotaError extends Error {}

interface Version {
  id: string;
  kind: "auto" | "manual" | "before_restore";
  label: string | null;
  shapeCount: number;
  createdAt: string;
  createdByName: string | null;
}

interface Props {
  boardId: string;
  editor: Editor;
  session: SessionClient | null;
  connected: boolean;
  onNotice: (notice: string) => void;
  onClose: () => void;
}

const PREVIEW_W = 240;
const PREVIEW_H = 150;

async function loadState(boardId: string, versionId: string): Promise<Uint8Array> {
  const res = await fetch(`/api/boards/${boardId}/versions/${versionId}`);
  if (!res.ok) throw new Error(`Version: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Kleine Vorschau einer Version (lädt beim Aufklappen). */
function Preview({ boardId, id }: { boardId: string; id: string }) {
  const t = useT();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    void loadState(boardId, id)
      .then((state) => {
        const canvas = ref.current;
        if (cancelled || !canvas) return;
        renderShapesPreview(
          canvas,
          shapesFromState(state),
          readCanvasTheme(),
          PREVIEW_W,
          PREVIEW_H,
          window.devicePixelRatio || 1,
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [boardId, id]);
  return (
    <canvas
      ref={ref}
      aria-label={t("board.versions.preview")}
      className="mt-2 rounded-ui border border-border"
      style={{ width: PREVIEW_W, height: PREVIEW_H }}
    />
  );
}

/**
 * Seitenleiste „Versionen“: stündliche, gespeicherte und vor dem Wiederherstellen gesicherte
 * Stände. Wiederherstellen ersetzt den Inhalt live bei allen (ein Undo-Schritt) – vorher wird
 * der aktuelle Stand als Version gesichert.
 */
export function VersionsPanel({ boardId, editor, session, connected, onNotice, onClose }: Props) {
  const t = useT();
  const locale = useLocale();
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [canRestore, setCanRestore] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const res = await fetch(`/api/boards/${boardId}/versions`, { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as { versions: Version[]; canRestore: boolean };
    setVersions(data.versions);
    setCanRestore(data.canRestore);
  }, [boardId]);

  useEffect(() => {
    let active = true;
    void fetch(`/api/boards/${boardId}/versions`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { versions: Version[]; canRestore: boolean } | null) => {
        if (!active || !data) return;
        setVersions(data.versions);
        setCanRestore(data.canRestore);
      });
    return () => {
      active = false;
    };
  }, [boardId]);

  /** Live-Stand dieses Browsers als Version sichern */
  const snapshot = async (kind: "manual" | "before_restore", name?: string) => {
    const query = new URLSearchParams({ kind, ...(name ? { label: name } : {}) });
    const res = await fetch(`/api/boards/${boardId}/versions?${query}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: encodeChanges(editor.board.store.doc) as Uint8Array<ArrayBuffer>,
    });
    if (res.status === 507) throw new QuotaError();
    if (!res.ok) throw new Error(`Version: ${res.status}`);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await snapshot("manual", label.trim() || undefined);
      setLabel("");
      onNotice(t("board.versions.saved"));
      await reload();
    } catch (error) {
      setError(t(error instanceof QuotaError ? "board.versions.quota" : "board.versions.error"));
    } finally {
      setBusy(false);
    }
  };

  const restore = async (v: Version) => {
    if (!connected) return setError(t("board.versions.offline"));
    if (!window.confirm(t("board.versions.restoreConfirm"))) return;
    setBusy(true);
    setError(null);
    try {
      await snapshot("before_restore");
      const shapes = shapesFromState(await loadState(boardId, v.id));
      editor.board.replaceAll(shapes);
      const at = formatDateTime(v.createdAt, locale);
      session?.send({ t: "restored", at });
      onNotice(t("board.versions.restored", { at }));
      await reload();
    } catch (error) {
      setError(t(error instanceof QuotaError ? "board.versions.quota" : "board.versions.error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside
      aria-label={t("board.versions.label")}
      className={`${panel} absolute top-3 right-3 z-10 max-h-[calc(100%-6rem)] w-72 flex-col overflow-hidden p-0`}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <h2 className="text-sm font-medium">{t("board.versions.title")}</h2>
        <button
          type="button"
          className="rounded-ui px-2 text-text-muted hover:bg-surface-muted"
          aria-label={t("board.versions.close")}
          onClick={onClose}
        >
          ×
        </button>
      </div>
      {canRestore && (
        <form onSubmit={save} className="flex gap-2 border-b border-border p-3">
          <input
            className={`${ui.input} py-1 text-sm`}
            aria-label={t("board.versions.labelPlaceholder")}
            placeholder={t("board.versions.labelPlaceholder")}
            maxLength={TECH_LIMITS.versionLabelMaxLength}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <button
            type="submit"
            className={`${ui.button} shrink-0 px-3 py-1 text-sm`}
            disabled={busy}
          >
            {t("board.versions.save")}
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="px-3 pt-2 text-sm text-text-muted">
          {error}
        </p>
      )}
      {versions && versions.length === 0 && (
        <p className="px-3 py-4 text-sm text-text-muted">{t("board.versions.empty")}</p>
      )}
      <ol className="overflow-y-auto py-1" data-testid="versions">
        {versions?.map((v) => (
          <li key={v.id} className="border-b border-border px-3 py-2 text-sm last:border-0">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium">{formatDateTime(v.createdAt, locale)}</span>
              <span className="text-xs text-text-muted">
                {t("board.versions.shapes", { n: v.shapeCount })}
              </span>
            </div>
            <div className="text-xs text-text-muted">
              {v.label ? `${v.label} · ` : ""}
              {t(`board.versions.kind.${v.kind}`)}
              {v.createdByName ? ` · ${t("board.versions.by", { name: v.createdByName })}` : ""}
            </div>
            <div className="mt-1 flex gap-1">
              <button
                type="button"
                className={ui.buttonGhost}
                aria-expanded={preview === v.id}
                onClick={() => setPreview((p) => (p === v.id ? null : v.id))}
              >
                {t("board.versions.preview")}
              </button>
              {canRestore && (
                <button
                  type="button"
                  className={ui.buttonGhost}
                  disabled={busy}
                  onClick={() => restore(v)}
                >
                  {t("board.versions.restore")}
                </button>
              )}
            </div>
            {preview === v.id && <Preview boardId={boardId} id={v.id} />}
          </li>
        ))}
      </ol>
    </aside>
  );
}
