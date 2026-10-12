import type { Box } from "./geometry/box.js";
import type { Vec } from "./geometry/vec.js";
import type { FrameShape, KanbanColumn, KanbanInfo } from "./model/shape.js";

/** Maße eines Kanban-Boards (Welteinheiten). */
export const KANBAN_COLUMN_W = 280;
export const KANBAN_PAD = 12;
export const KANBAN_HEADER = 48;
export const KANBAN_FOOTER = 44;
export const KANBAN_GAP = 10;
export const KANBAN_CARD_W = KANBAN_COLUMN_W - KANBAN_PAD * 2;
export const KANBAN_CARD_H = 110;
/** Höchste Schriftgröße auf Karten (Stickies passen ihre Schrift sonst bis 40 an) */
export const KANBAN_CARD_MAX_FONT = 18;
/** Schriftgröße der Spaltennamen und der „+ Karte“-Zeile */
export const KANBAN_TITLE_FONT = 15;
const KANBAN_MIN_H = 360;

export type KanbanFrame = FrameShape & { kanban: KanbanInfo };

/** Karte, wie das Layout sie braucht. */
export interface KanbanCardInfo {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  column?: string;
}

export interface KanbanLayout {
  /** Neue Lage je Karte samt Spalte */
  cards: Map<string, { x: number; y: number; w: number; h: number; column: string }>;
  w: number;
  h: number;
}

/** Index der Spalte unter der Weltkoordinate x (am Rand: erste bzw. letzte Spalte). */
export function columnIndexAt(k: Pick<KanbanFrame, "x" | "kanban">, x: number): number {
  const i = Math.floor((x - k.x) / KANBAN_COLUMN_W);
  return Math.max(0, Math.min(k.kanban.columns.length - 1, i));
}

/** Rahmen einer Spalte (ganze Höhe). */
export function columnBox(k: Pick<KanbanFrame, "x" | "y" | "h">, index: number): Box {
  const minX = k.x + index * KANBAN_COLUMN_W;
  return { minX, minY: k.y, maxX: minX + KANBAN_COLUMN_W, maxY: k.y + k.h };
}

/** Bereich „+ Karte“ unten in einer Spalte. */
export function footerBox(k: Pick<KanbanFrame, "x" | "y" | "h">, index: number): Box {
  const c = columnBox(k, index);
  return { ...c, minY: c.maxY - KANBAN_FOOTER };
}

/** Kopfzeile einer Spalte (Name). */
export function headerBox(k: Pick<KanbanFrame, "x" | "y" | "h">, index: number): Box {
  const c = columnBox(k, index);
  return { ...c, maxY: c.minY + KANBAN_HEADER };
}

export const inBox = (b: Box, p: Vec): boolean =>
  p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;

/**
 * Karten je Spalte von oben nach unten stapeln. Die Spalte einer Karte ist ihr `column`-Feld
 * (sofern gültig), sonst die Spalte unter ihrem Mittelpunkt; die Reihenfolge folgt der
 * aktuellen Höhe. Das Board wächst mit der längsten Spalte.
 */
export function layoutKanban(
  k: Pick<KanbanFrame, "x" | "y" | "kanban">,
  cards: readonly KanbanCardInfo[],
): KanbanLayout {
  const columns = k.kanban.columns;
  const valid = new Set(columns.map((c) => c.id));
  const stacks = new Map<string, KanbanCardInfo[]>(columns.map((c) => [c.id, []]));
  for (const card of cards) {
    const col =
      card.column && valid.has(card.column)
        ? card.column
        : columns[columnIndexAt(k, card.x + card.w / 2)]!.id;
    stacks.get(col)!.push(card);
  }
  const out: KanbanLayout["cards"] = new Map();
  let tallest = 0;
  columns.forEach((col: KanbanColumn, i) => {
    const stack = stacks.get(col.id)!;
    stack.sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2) || (a.id < b.id ? -1 : 1));
    let y = k.y + KANBAN_HEADER;
    for (const card of stack) {
      out.set(card.id, {
        x: k.x + i * KANBAN_COLUMN_W + KANBAN_PAD,
        y,
        w: KANBAN_CARD_W,
        h: KANBAN_CARD_H,
        column: col.id,
      });
      y += KANBAN_CARD_H + KANBAN_GAP;
    }
    tallest = Math.max(tallest, stack.length);
  });
  const content = KANBAN_HEADER + tallest * (KANBAN_CARD_H + KANBAN_GAP) + KANBAN_FOOTER;
  return { cards: out, w: columns.length * KANBAN_COLUMN_W, h: Math.max(KANBAN_MIN_H, content) };
}
