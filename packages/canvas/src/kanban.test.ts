import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { sticky, strip } from "./__fixtures__/shapes.js";
import { Board } from "./board.js";
import {
  KANBAN_CARD_H,
  KANBAN_COLUMN_W,
  KANBAN_HEADER,
  columnIndexAt,
  layoutKanban,
} from "./kanban.js";
import { isKanban, type Shape, type StickyShape } from "./model/shape.js";

const kanbanOf = (board: Board, id: string) => {
  const k = board.store.get(id);
  if (!isKanban(k)) throw new Error("kein Kanban");
  return k;
};
const card = (board: Board, id: string) => board.store.get(id) as StickyShape;

function setup() {
  const board = new Board(new Y.Doc());
  const id = board.createKanban({ x: 0, y: 0 }, ["To Do", "Doing", "Done"], "Kanban");
  const k = kanbanOf(board, id);
  const [todo, doing, done] = k.kanban.columns.map((c) => c.id);
  return { board, id, todo: todo!, doing: doing!, done: done! };
}

describe("Kanban-Layout", () => {
  const k = {
    x: 0,
    y: 0,
    kanban: {
      columns: [
        { id: "a", name: "A" },
        { id: "b", name: "B" },
      ],
    },
  };

  it("findet die Spalte unter x und klemmt am Rand", () => {
    expect(columnIndexAt(k, 10)).toBe(0);
    expect(columnIndexAt(k, KANBAN_COLUMN_W + 1)).toBe(1);
    expect(columnIndexAt(k, -500)).toBe(0);
    expect(columnIndexAt(k, 99_999)).toBe(1);
  });

  it("stapelt Karten je Spalte nach Höhe und wächst mit der längsten", () => {
    const cards = [
      { id: "1", x: 0, y: 500, w: 10, h: 10, column: "a" },
      { id: "2", x: 0, y: 100, w: 10, h: 10, column: "a" },
      // ohne gültige Spalte: Spalte unter dem Mittelpunkt
      { id: "3", x: KANBAN_COLUMN_W + 20, y: 0, w: 10, h: 10, column: "weg" },
    ];
    const l = layoutKanban(k, cards);
    expect(l.cards.get("2")!.y).toBe(KANBAN_HEADER);
    expect(l.cards.get("1")!.y).toBeGreaterThan(l.cards.get("2")!.y + KANBAN_CARD_H - 1);
    expect(l.cards.get("3")!.column).toBe("b");
    expect(l.w).toBe(2 * KANBAN_COLUMN_W);
    const many = Array.from({ length: 8 }, (_, i) => ({ id: `${i}`, x: 0, y: i, w: 1, h: 1 }));
    expect(layoutKanban(k, many).h).toBeGreaterThan(8 * KANBAN_CARD_H);
  });
});

describe("Kanban im Board", () => {
  it("legt Karten am Spaltenende an, ein Undo-Schritt je Karte", () => {
    const { board, id, todo } = setup();
    const a = board.addKanbanCard(id, todo)!;
    const b = board.addKanbanCard(id, todo)!;
    expect(card(board, a)).toMatchObject({ parentId: id, column: todo });
    expect(card(board, b).y).toBeGreaterThan(card(board, a).y);
    board.undo();
    expect(board.store.has(b)).toBe(false);
  });

  it("Tab in einer Karte legt die nächste darunter in derselben Spalte an", () => {
    const { board, id, doing } = setup();
    const a = board.addKanbanCard(id, doing)!;
    const c = board.addKanbanCard(id, doing)!;
    const b = board.createNeighborSticky(a, "right")!;
    expect(card(board, b).column).toBe(doing);
    expect(card(board, b).y).toBeGreaterThan(card(board, a).y);
    expect(card(board, c).y).toBeGreaterThan(card(board, b).y);
  });

  it("Ziehen in eine andere Spalte ändert die Spalte; Herausziehen löst die Karte", () => {
    const { board, id, todo, done } = setup();
    const a = board.addKanbanCard(id, todo)!;
    board.addKanbanCard(id, todo);
    board.translate([a], 2 * KANBAN_COLUMN_W, 0);
    expect(card(board, a).column).toBe(done);
    expect(card(board, a).x).toBe(kanbanOf(board, id).x + 2 * KANBAN_COLUMN_W + 12);
    board.translate([a], 5000, 0);
    expect(card(board, a).parentId).toBeUndefined();
    expect(card(board, a).column).toBeUndefined();
  });

  it("ein hineingezogenes Sticky wird zur Karte", () => {
    const { board, id, doing } = setup();
    const k = kanbanOf(board, id);
    const [s] = board.createShapes([strip(sticky({ x: k.x - 1000, y: k.y }))]);
    board.translate([s!], 1000 + KANBAN_COLUMN_W + 20, 60);
    expect(card(board, s!)).toMatchObject({ parentId: id, column: doing, w: 256 });
  });

  it("Spalten anfügen, umbenennen und entfernen; Karten wandern mit", () => {
    const { board, id, todo, doing } = setup();
    const w = kanbanOf(board, id).w;
    const col = board.addKanbanColumn(id, "Review")!;
    expect(kanbanOf(board, id).w).toBe(w + KANBAN_COLUMN_W);
    board.renameKanbanColumn(id, col, "QA");
    expect(kanbanOf(board, id).kanban.columns.at(-1)).toEqual({ id: col, name: "QA" });
    const a = board.addKanbanCard(id, todo)!;
    const b = board.addKanbanCard(id, doing)!;
    board.removeKanbanColumn(id, doing);
    expect(kanbanOf(board, id).kanban.columns.map((c) => c.id)).not.toContain(doing);
    expect(card(board, b).column).toBe(todo);
    expect(card(board, b).y).toBeGreaterThan(card(board, a).y);
    board.undo();
    expect(card(board, b).column).toBe(doing);
  });

  it("Löschen einer Karte schließt die Lücke; das Board nimmt Karten mit", () => {
    const { board, id, todo } = setup();
    const a = board.addKanbanCard(id, todo)!;
    const b = board.addKanbanCard(id, todo)!;
    board.deleteShapes([a]);
    expect(card(board, b).y).toBe(kanbanOf(board, id).y + KANBAN_HEADER);
    board.select([id]);
    const copy = board.copySelected()!;
    board.paste(copy);
    const pasted = board.store.sorted().filter((s: Shape) => s.type === "sticky");
    expect(pasted).toHaveLength(2);
    expect(new Set(pasted.map((s) => s.parentId)).size).toBe(2);
  });
});
