"use client";

import type { Editor, FrameEntry } from "@wytboard/canvas";
import { TECH_LIMITS } from "@wytboard/shared";
import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { panel } from "./toolbar";

interface Props {
  editor: Editor;
  readonly: boolean;
  onClose: () => void;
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

/** Seitenleiste „Frames“: Klick springt zum Frame, Doppelklick benennt um. */
export function FramePanel({ editor, readonly, onClose }: Props) {
  const entries = useFrameEntries(editor);
  const [renaming, setRenaming] = useState<string | null>(null);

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
            <li key={f.id}>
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
                  title={readonly ? undefined : t("board.frames.renameHint")}
                  onClick={() => editor.zoomToShape(f.id)}
                  onDoubleClick={() => !readonly && setRenaming(f.id)}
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
