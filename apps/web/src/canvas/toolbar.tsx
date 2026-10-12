"use client";

import type { Editor, EditorState, ToolId } from "@wytboard/canvas";
import type { ReactNode } from "react";
import { t } from "@/i18n";

const panel = "flex gap-1 rounded-ui border border-border bg-surface-raised p-1 shadow-soft";
const iconButton =
  "inline-flex size-9 items-center justify-center rounded-ui text-text hover:bg-surface-muted disabled:opacity-40 disabled:hover:bg-transparent aria-pressed:bg-brand aria-pressed:text-brand-contrast";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

const TOOL_ICONS: Record<ToolId, ReactNode> = {
  select: <path d="M5 3l14 8-6 2-3 6z" />,
  hand: (
    <path d="M8 13V5.5a1.5 1.5 0 013 0V12m0-1V4.5a1.5 1.5 0 013 0V12m0-6.5a1.5 1.5 0 013 0V14a6 6 0 01-6 6h-1a6 6 0 01-5-2.7L3.5 14a1.5 1.5 0 012.5-1.6L8 15" />
  ),
  rect: <rect x="4" y="6" width="16" height="12" rx="1" />,
  ellipse: <ellipse cx="12" cy="12" rx="8" ry="6" />,
  line: <path d="M5 19L19 5" />,
};

const TOOL_KEYS: Record<ToolId, string> = {
  select: "V",
  hand: "H",
  rect: "R",
  ellipse: "O",
  line: "L",
};
const EDIT_TOOLS: ToolId[] = ["rect", "ellipse", "line"];

interface Props {
  editor: Editor;
  state: EditorState;
}

/** Werkzeugleiste links, Verlauf unten links, Zoom unten rechts. */
export function Toolbar({ editor, state }: Props) {
  const tools: ToolId[] = state.readonly ? ["select", "hand"] : ["select", "hand", ...EDIT_TOOLS];
  const zoom = `${Math.round(state.zoom * 100)} %`;

  return (
    <>
      <div
        role="toolbar"
        aria-label={t("board.tools.label")}
        aria-orientation="vertical"
        className={`${panel} absolute top-1/2 left-3 -translate-y-1/2 flex-col`}
      >
        {tools.map((tool) => (
          <button
            key={tool}
            type="button"
            className={iconButton}
            aria-pressed={state.tool === tool}
            aria-label={t(`board.tools.${tool}`)}
            title={`${t(`board.tools.${tool}`)} (${TOOL_KEYS[tool]})`}
            onClick={() => editor.setTool(tool)}
          >
            <Icon>{TOOL_ICONS[tool]}</Icon>
          </button>
        ))}
        {!state.readonly && (
          <button
            type="button"
            className={iconButton}
            aria-pressed={state.gridSnap}
            aria-label={t("board.gridSnap")}
            title={t("board.gridSnap")}
            onClick={() => editor.setGridSnap(!state.gridSnap)}
          >
            <Icon>
              <path d="M4 9h16M4 15h16M9 4v16M15 4v16" />
            </Icon>
          </button>
        )}
      </div>

      {state.readonly ? (
        <div className={`${panel} absolute bottom-3 left-3 px-3 py-2 text-sm text-text-muted`}>
          {t("board.readonly")}
        </div>
      ) : (
        <div
          role="group"
          aria-label={t("board.history")}
          className={`${panel} absolute bottom-3 left-3`}
        >
          <button
            type="button"
            className={iconButton}
            aria-label={t("board.undo")}
            title={`${t("board.undo")} (Strg+Z)`}
            disabled={!state.canUndo}
            onClick={() => editor.undo()}
          >
            <Icon>
              <path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3" />
            </Icon>
          </button>
          <button
            type="button"
            className={iconButton}
            aria-label={t("board.redo")}
            title={`${t("board.redo")} (Strg+Umschalt+Z)`}
            disabled={!state.canRedo}
            onClick={() => editor.redo()}
          >
            <Icon>
              <path d="M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3" />
            </Icon>
          </button>
        </div>
      )}

      <div
        role="group"
        aria-label={t("board.zoom")}
        className={`${panel} absolute right-3 bottom-3 items-center`}
      >
        <button
          type="button"
          className={iconButton}
          aria-label={t("board.zoomOut")}
          title={`${t("board.zoomOut")} (Strg+−)`}
          onClick={() => editor.zoomOut()}
        >
          <Icon>
            <path d="M5 12h14" />
          </Icon>
        </button>
        <button
          type="button"
          className="h-9 min-w-16 rounded-ui px-2 text-sm tabular-nums hover:bg-surface-muted"
          aria-label={t("board.zoomReset")}
          title={`${t("board.zoomReset")} (Strg+0)`}
          onClick={() => editor.resetZoom()}
        >
          {zoom}
        </button>
        <button
          type="button"
          className={iconButton}
          aria-label={t("board.zoomIn")}
          title={`${t("board.zoomIn")} (Strg++)`}
          onClick={() => editor.zoomIn()}
        >
          <Icon>
            <path d="M5 12h14M12 5v14" />
          </Icon>
        </button>
        <button
          type="button"
          className={iconButton}
          aria-label={t("board.zoomFit")}
          title={`${t("board.zoomFit")} (Umschalt+1)`}
          onClick={() => editor.zoomToFit()}
        >
          <Icon>
            <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
          </Icon>
        </button>
      </div>
    </>
  );
}
