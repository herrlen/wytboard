import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createBenchShapes } from "./bench.js";
import { Board, PASTE_OFFSET } from "./board.js";
import { defaultStyle, type Shape } from "./model/shape.js";

function rectProps(x: number, y: number): Omit<Shape, "id" | "index"> {
  return { type: "rect", x, y, w: 10, h: 10, rotation: 0, ...defaultStyle("rect") };
}

function setup() {
  const board = new Board(new Y.Doc());
  const [a, b, c] = board.createShapes([rectProps(0, 0), rectProps(5, 5), rectProps(100, 100)]);
  return { board, a: a!, b: b!, c: c! };
}

const order = (board: Board) => board.store.sorted().map((s) => s.id);

describe("Board", () => {
  it("legt Formen an, sortiert sie und findet sie räumlich", () => {
    const { board, a, b, c } = setup();
    expect(order(board)).toEqual([a, b, c]);
    expect(
      board.store.search({ minX: 90, minY: 90, maxX: 200, maxY: 200 }).map((s) => s.id),
    ).toEqual([c]);
    // Oberste Form gewinnt beim Treffer
    expect(board.store.hitTest({ x: 7, y: 7 }, 0)?.id).toBe(b);
  });

  it("aktualisiert den Index nach dem Verschieben", () => {
    const { board, a } = setup();
    board.store.sorted(); // Reihenfolge-Cache füllen
    board.translate([a], 500, 0);
    expect(board.store.sorted()[0]).toMatchObject({ id: a, x: 500 });
    expect(board.store.hitTest({ x: 505, y: 5 }, 0)?.id).toBe(a);
    expect(board.store.hitTest({ x: 2, y: 2 }, 0)).toBeNull();
  });

  it("löscht die Auswahl und macht es rückgängig", () => {
    const { board, a, b } = setup();
    board.select([a, b]);
    board.deleteSelected();
    expect(board.store.size).toBe(1);
    expect(board.getSelection()).toEqual([]);
    expect(board.getState().canUndo).toBe(true);
    board.undo();
    expect(board.store.size).toBe(3);
    expect(board.getSelection()).toEqual([a, b]);
    board.redo();
    expect(board.store.size).toBe(1);
  });

  it("fasst eine Geste zu einem Undo-Schritt zusammen", () => {
    const { board, a } = setup();
    board.mark();
    for (let i = 1; i <= 10; i++) board.store.transact(() => board.store.update(a, { x: i * 10 }));
    board.mark();
    expect(board.store.get(a)?.x).toBe(100);
    board.undo();
    expect(board.store.get(a)?.x).toBe(0);
  });

  it("dupliziert mit Versatz oberhalb der Originale", () => {
    const { board, a } = setup();
    board.select([a]);
    board.duplicateSelected();
    const [copy] = board.getSelection();
    expect(copy).not.toBe(a);
    expect(board.store.get(copy!)).toMatchObject({ x: PASTE_OFFSET, y: PASTE_OFFSET });
    expect(order(board).at(-1)).toBe(copy);
  });

  it("kopiert und fügt ein, wiederholtes Einfügen versetzt weiter", () => {
    const { board, c } = setup();
    board.select([c]);
    const text = board.copySelected()!;
    expect(board.paste(text)).toBe(true);
    expect(board.selectedShapes()[0]).toMatchObject({ x: 100 + PASTE_OFFSET });
    board.paste(text);
    expect(board.selectedShapes()[0]).toMatchObject({ x: 100 + 2 * PASTE_OFFSET });
    expect(board.store.size).toBe(5);
  });

  it("fügt außerhalb des Sichtbereichs in dessen Mitte ein", () => {
    const { board, c } = setup();
    board.select([c]);
    const text = board.copySelected()!;
    board.paste(text, { minX: 1000, minY: 1000, maxX: 1200, maxY: 1200 });
    const pasted = board.selectedShapes()[0]!;
    expect(pasted.x + pasted.w / 2).toBeCloseTo(1100);
  });

  it("weist fremde oder ungültige Zwischenablage ab", () => {
    const { board } = setup();
    expect(board.paste("hallo")).toBe(false);
    expect(board.paste(JSON.stringify({ wytboard: 1, shapes: [{ id: "x" }] }))).toBe(false);
    expect(board.store.size).toBe(3);
  });

  it("ändert Ebenen: nach vorn, nach hinten, ganz nach vorn/hinten", () => {
    const { board, a, b, c } = setup();
    board.select([a]);
    board.bringForward();
    expect(order(board)).toEqual([b, a, c]);
    board.bringToFront();
    expect(order(board)).toEqual([b, c, a]);
    board.select([c]);
    board.sendBackward();
    expect(order(board)).toEqual([c, b, a]);
    board.select([a]);
    board.sendToBack();
    expect(order(board)).toEqual([a, c, b]);
    board.undo();
    expect(order(board)).toEqual([c, b, a]);
  });

  it("ignoriert ungültige Formen aus fremden Änderungen", () => {
    const doc = new Y.Doc();
    const board = new Board(doc);
    const remote = new Y.Doc();
    const shapes = remote.getMap<Y.Map<unknown>>("shapes");
    remote.transact(() => {
      const good = new Y.Map<unknown>();
      for (const [k, v] of Object.entries({ ...rectProps(0, 0), index: "a0" })) good.set(k, v);
      shapes.set("good", good);
      const bad = new Y.Map<unknown>();
      bad.set("type", "rect");
      bad.set("x", "kaputt");
      shapes.set("bad", bad);
    });
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(remote));
    expect(board.store.size).toBe(1);
    expect(board.store.get("good")).toBeDefined();
  });

  it("verwaltet 2.000 Formen für die Messlatte", () => {
    const board = new Board(new Y.Doc());
    board.createShapes(createBenchShapes(2000));
    expect(board.store.size).toBe(2000);
    const visible = board.store.search({ minX: 0, minY: 0, maxX: 1000, maxY: 700 });
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.length).toBeLessThan(100);
  });
});
