"use client";

import {
  STICKY_COLORS,
  isGeo,
  type Editor,
  type EditorState,
  type PaletteColor,
  type Shape,
} from "@wytboard/canvas";
import { useT } from "@/i18n/client";
import { Icon, iconButton, panel } from "./toolbar";

/** Farbfelder je Farbschlüssel – Klassen aus den Design-Tokens (Regel 3). */
const SWATCH: Record<PaletteColor, string> = {
  fill: "bg-canvas-shape-fill",
  stroke: "bg-canvas-shape-stroke",
  yellow: "bg-sticky-yellow",
  orange: "bg-sticky-orange",
  pink: "bg-sticky-pink",
  violet: "bg-sticky-violet",
  blue: "bg-sticky-blue",
  green: "bg-sticky-green",
};

const FILL_COLORS: PaletteColor[] = ["fill", ...STICKY_COLORS];
/** Abstand über der Auswahl – oberhalb des Drehgriffs (24 px), damit er greifbar bleibt */
const GAP = 44;

interface Props {
  editor: Editor;
  state: EditorState;
}

function colorsFor(shapes: Shape[]): { colors: PaletteColor[]; current: PaletteColor | null } {
  if (shapes.length === 0) return { colors: [], current: null };
  if (shapes.every((s) => s.type === "sticky")) {
    const first = shapes[0]!.type === "sticky" ? shapes[0]!.color : null;
    return { colors: [...STICKY_COLORS], current: first };
  }
  if (shapes.every(isGeo)) {
    const first = shapes[0]!;
    const current = isGeo(first) && first.fill !== "none" ? first.fill : null;
    return { colors: FILL_COLORS, current };
  }
  return { colors: [], current: null };
}

/**
 * Kontextleiste über der Auswahl: Farben für Stickies und Formen, Pfeilspitzen für Linien,
 * Löschen. Erscheint nicht während einer Geste oder beim Schreiben.
 */
export function ContextBar({ editor, state }: Props) {
  const t = useT();
  const box = state.selectionBox;
  if (state.readonly || state.busy || state.editingId || !box || state.selectedIds.length === 0) {
    return null;
  }
  // selectionVersion sorgt dafür, dass diese Komponente nach Farbänderungen neu rendert
  void state.selectionVersion;
  const shapes = editor.board.selectedShapes();
  const { colors, current } = colorsFor(shapes);
  const stickies = shapes.length > 0 && shapes.every((s) => s.type === "sticky");
  const showAuthor = stickies && shapes.every((s) => s.type === "sticky" && s.showAuthor === true);
  const connector = shapes.length === 1 && shapes[0]!.type === "connector" ? shapes[0]! : null;
  const kanban = editor.selectedKanban() !== null;

  const left = (box.minX + box.maxX) / 2;
  const top = box.minY - GAP;

  return (
    <div
      role="toolbar"
      aria-label={t("board.context.label")}
      className={`${panel} absolute z-10 -translate-x-1/2 -translate-y-full items-center`}
      style={{ left: Math.max(120, left), top: Math.max(56, top) }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {colors.map((color) => (
        <button
          key={color}
          type="button"
          className="inline-flex size-9 items-center justify-center rounded-ui hover:bg-surface-muted aria-pressed:bg-surface-muted"
          aria-pressed={current === color}
          aria-label={t("board.context.color", { name: t(`board.colors.${color}`) })}
          title={t(`board.colors.${color}`)}
          onClick={() => editor.setStyle({ color })}
        >
          <span
            className={`size-5 rounded-full border border-border ${SWATCH[color]} ${current === color ? "ring-2 ring-brand ring-offset-1" : ""}`}
          />
        </button>
      ))}
      {connector?.type === "connector" && (
        <>
          <button
            type="button"
            className={iconButton}
            aria-pressed={connector.startHead === "arrow"}
            aria-label={t("board.context.startHead")}
            title={t("board.context.startHead")}
            onClick={() =>
              editor.setStyle({ startHead: connector.startHead === "arrow" ? "none" : "arrow" })
            }
          >
            <Icon>
              <path d="M20 12H4M9 7l-5 5 5 5" />
            </Icon>
          </button>
          <button
            type="button"
            className={iconButton}
            aria-pressed={connector.endHead === "arrow"}
            aria-label={t("board.context.endHead")}
            title={t("board.context.endHead")}
            onClick={() =>
              editor.setStyle({ endHead: connector.endHead === "arrow" ? "none" : "arrow" })
            }
          >
            <Icon>
              <path d="M4 12h16M15 7l5 5-5 5" />
            </Icon>
          </button>
          <button
            type="button"
            className={iconButton}
            aria-pressed={connector.dash === true}
            aria-label={t("board.context.dash")}
            title={t("board.context.dash")}
            onClick={() => editor.setStyle({ dash: connector.dash !== true })}
          >
            <Icon>
              <path d="M3 12h4M10 12h4M17 12h4" />
            </Icon>
          </button>
          <button
            type="button"
            className={iconButton}
            aria-pressed={connector.route === "curve"}
            aria-label={t("board.context.curve")}
            title={t("board.context.curve")}
            onClick={() =>
              editor.setStyle({ route: connector.route === "curve" ? "straight" : "curve" })
            }
          >
            <Icon>
              <path d="M4 18c6 0 4-12 16-12" />
            </Icon>
          </button>
          <button
            type="button"
            className={iconButton}
            aria-label={t("board.context.editLabel")}
            title={t("board.context.editLabel")}
            onClick={() => editor.startEditing(connector.id)}
          >
            <Icon>
              <path d="M6 7V5h12v2M12 5v14M9 19h6" />
            </Icon>
          </button>
        </>
      )}
      {kanban && (
        <button
          type="button"
          className="inline-flex h-9 items-center gap-1 rounded-ui px-2 text-sm hover:bg-surface-muted"
          title={t("board.kanban.addColumnHint")}
          onClick={() => editor.addKanbanColumn()}
        >
          <Icon>
            <path d="M12 5v14M5 12h14" />
          </Icon>
          {t("board.kanban.addColumn")}
        </button>
      )}
      {stickies && (
        <button
          type="button"
          className={iconButton}
          aria-pressed={showAuthor}
          aria-label={t("board.context.showAuthor")}
          title={t("board.context.showAuthor")}
          onClick={() => editor.setShowAuthor(!showAuthor)}
        >
          <Icon>
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21a8 8 0 0 1 16 0" />
          </Icon>
        </button>
      )}
      <button
        type="button"
        className={iconButton}
        aria-label={t("board.context.delete")}
        title={`${t("board.context.delete")} (Entf)`}
        onClick={() => editor.deleteSelected()}
      >
        <Icon>
          <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
        </Icon>
      </button>
    </div>
  );
}
