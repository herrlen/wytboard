"use client";

import { reorderFrames, type Editor, type FrameEntry } from "@wytboard/canvas";
import { TECH_LIMITS } from "@wytboard/shared";
import { useEffect, useState } from "react";
import { useT } from "@/i18n/client";
import { panel } from "./toolbar";

interface Props {
  editor: Editor;
  readonly: boolean;
  onClose: () => void;
  /** Präsentation ab diesem Frame starten */
  onPresent?: (startId?: string) => void;
}

/** Frame-Liste der Seitenleiste; folgt Änderungen am Board (auch von anderen), höchstens 1× pro Frame. */
function useFrameEntries(editor: Editor): FrameEntry[] {
  const [entries, setEntries] = useState<FrameEntry[]>(() => editor.frameEntries());
  useEffect(() => {
    let frame = 0;
    const unsubscribe = editor.board.store.subscribe(() => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setEntries(editor.frameEntries());
      });
    });
    return () => {
      unsubscribe();
      cancelAnimationFrame(frame);
    };
  }, [editor]);
  return entries;
}

/**
 * Seitenleiste „Frames“: Klick springt zum Frame, Doppelklick benennt um, Ziehen (oder Alt+↑/↓)
 * ändert die Reihenfolge – sie gilt auch für die Präsentation.
 */
export function FramePanel({ editor, readonly, onClose, onPresent }: Props) {
  const t = useT();
  const entries = useFrameEntries(editor);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);

  /** Frame an Position `to` (Index in der Liste ohne ihn) verschieben – ein Undo-Schritt. */
  const move = (id: string, to: number) => {
    const patches = reorderFrames(
      entries.map((f) => f.id),
      id,
      to,
    );
    const order = new Map(patches.map((p) => [p.id, p.order]));
    editor.board.updateShapes([...order.keys()], (s) =>
      s.type === "frame" && order.has(s.id) ? { order: order.get(s.id)! } : null,
    );
  };

  const drop = () => {
    if (dragging !== null && dropAt !== null) {
      const from = entries.findIndex((f) => f.id === dragging);
      move(dragging, dropAt > from ? dropAt - 1 : dropAt);
    }
    setDragging(null);
    setDropAt(null);
  };

  const rename = (id: string, name: string) => {
    setRenaming(null);
    editor.board.updateShapes([id], { name: name.trim() || t("board.frameName") });
  };

  return (
    <aside
      aria-label={t("board.frames.label")}
      className={`${panel} absolute top-3 right-3 z-10 max-h-[calc(100%-6rem)] w-64 flex-col overflow-hidden p-0`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between border-b border-border px-3 py-2">
        <h2 className="text-sm font-medium">{t("board.frames.title")}</h2>
        {onPresent && entries.length > 0 && (
          <button
            type="button"
            className="ml-auto rounded-ui px-2 py-0.5 text-sm text-brand hover:bg-surface-muted"
            onClick={() => onPresent()}
          >
            ▶ {t("board.frames.present")}
          </button>
        )}
        <button
          type="button"
          className="rounded-ui px-2 text-text-muted hover:bg-surface-muted"
          aria-label={t("board.frames.close")}
          onClick={onClose}
        >
          ×
        </button>
      </div>
      {entries.length === 0 ? (
        <p className="px-3 py-4 text-sm text-text-muted">{t("board.frames.empty")}</p>
      ) : (
        <ol className="overflow-y-auto py-1">
          {entries.map((f, i) => (
            <li
              key={f.id}
              draggable={!readonly && renaming !== f.id}
              data-testid="frame-entry"
              className={`${dragging === f.id ? "opacity-50" : ""} ${dropAt === i ? "border-t-2 border-brand" : "border-t-2 border-transparent"}`}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", f.id);
                setDragging(f.id);
              }}
              onDragOver={(e) => {
                if (!dragging) return;
                e.preventDefault();
                const rect = e.currentTarget.getBoundingClientRect();
                setDropAt(e.clientY > rect.top + rect.height / 2 ? i + 1 : i);
              }}
              onDrop={(e) => {
                e.preventDefault();
                drop();
              }}
              onDragEnd={() => {
                setDragging(null);
                setDropAt(null);
              }}
            >
              {renaming === f.id ? (
                <input
                  autoFocus
                  aria-label={t("board.frames.rename")}
                  defaultValue={f.name}
                  maxLength={TECH_LIMITS.frameNameMaxLength}
                  className="mx-2 my-1 w-[calc(100%-1rem)] rounded-ui border border-border bg-surface px-2 py-1 text-sm"
                  onBlur={(e) => rename(f.id, e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                    if (e.key === "Escape") setRenaming(null);
                  }}
                />
              ) : (
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-surface-muted"
                  title={
                    readonly
                      ? undefined
                      : `${t("board.frames.renameHint")} · ${t("board.frames.dragHint")}`
                  }
                  onClick={() => editor.zoomToShape(f.id)}
                  onDoubleClick={() => !readonly && setRenaming(f.id)}
                  onKeyDown={(e) => {
                    if (readonly || !e.altKey) return;
                    if (e.key === "ArrowUp" && i > 0) move(f.id, i - 1);
                    else if (e.key === "ArrowDown" && i < entries.length - 1) move(f.id, i + 1);
                    else return;
                    e.preventDefault();
                  }}
                >
                  <span className="w-5 shrink-0 text-right text-xs text-text-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{f.name || t("board.frameName")}</span>
                  <span className="text-xs text-text-muted">{f.count}</span>
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </aside>
  );
}
