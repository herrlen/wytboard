import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { Board } from "./board.js";
import { boxesIntersect } from "./geometry/box.js";
import {
  MIND_LEVEL_GAP,
  layoutMindmap,
  mindEdge,
  mindNodeSize,
  type MindNodeInfo,
} from "./mindmap.js";
import { isMindNode, type Shape } from "./model/shape.js";

/** Feste Zeichenbreite statt Canvas-Messung. */
const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;

const node = (id: string, parent: string | null, p: Partial<MindNodeInfo> = {}): MindNodeInfo => ({
  id,
  parent,
  x: 0,
  y: 0,
  w: 100,
  h: 40,
  ...p,
});

function boardWithSizer(): Board {
  const board = new Board(new Y.Doc());
  board.setMindSizer((s) => mindNodeSize(s, measure));
  return board;
}

const box = (s: Shape) => ({ minX: s.x, minY: s.y, maxX: s.x + s.w, maxY: s.y + s.h });

describe("Mindmap-Layout", () => {
  it("lässt die Wurzel stehen und setzt Kinder in die nächste Spalte", () => {
    const pos = layoutMindmap("r", [
      node("r", null, { x: 10, y: 20 }),
      node("a", "r"),
      node("b", "r", { y: 100 }),
    ]);
    expect(pos.get("r")).toEqual({ x: 10, y: 20 });
    expect(pos.get("a")!.x).toBe(10 + 100 + MIND_LEVEL_GAP);
    expect(pos.get("a")!.y).toBeLessThan(pos.get("b")!.y);
    // Kinder zentriert um die Wurzel
    const mid = (pos.get("a")!.y + pos.get("b")!.y + 40) / 2;
    expect(mid).toBeCloseTo(20 + 20);
  });

  it("legt linke Hauptäste spiegelbildlich an", () => {
    const pos = layoutMindmap("r", [node("r", null), node("l", "r", { side: "left", w: 80 })]);
    expect(pos.get("l")!.x).toBe(-MIND_LEVEL_GAP - 80);
  });

  it("überlappt auch bei tiefen Bäumen nicht", () => {
    const nodes = [node("r", null)];
    for (let i = 0; i < 4; i++) {
      nodes.push(node(`a${i}`, "r", { y: i * 10 }));
      for (let j = 0; j < 3; j++) nodes.push(node(`a${i}-${j}`, `a${i}`, { y: j * 10 }));
    }
    const pos = layoutMindmap("r", nodes);
    const boxes = nodes.map((n) => {
      const p = pos.get(n.id)!;
      return { minX: p.x, minY: p.y, maxX: p.x + n.w - 1, maxY: p.y + n.h - 1 };
    });
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++)
        expect(boxesIntersect(boxes[i]!, boxes[j]!), `${nodes[i]!.id}/${nodes[j]!.id}`).toBe(false);
  });

  it("verbindet Eltern und Kind von Seite zu Seite", () => {
    const e = mindEdge({ x: 0, y: 0, w: 100, h: 40 }, { x: 200, y: 100, w: 80, h: 20 });
    expect(e.a).toEqual({ x: 100, y: 20 });
    expect(e.b).toEqual({ x: 200, y: 110 });
    const left = mindEdge({ x: 0, y: 0, w: 100, h: 40 }, { x: -200, y: 0, w: 80, h: 40 });
    expect(left.b.x).toBe(-120);
  });

  it("misst Knoten nach ihrem Text", () => {
    const short = mindNodeSize({ text: "a", fontSize: 16 }, measure);
    const long = mindNodeSize({ text: "ein deutlich längerer Text", fontSize: 16 }, measure);
    expect(long.w).toBeGreaterThan(short.w);
    expect(long.h).toBe(short.h);
  });
});

describe("Mindmap im Board", () => {
  it("Tab legt Kinder, Enter Geschwister an – je ein Undo-Schritt", () => {
    const board = boardWithSizer();
    const root = board.createMindRoot({ x: 0, y: 0 });
    const a = board.addMindNode(root, "child")!;
    const b = board.addMindNode(a, "sibling")!;
    const a1 = board.addMindNode(a, "child")!;
    const sa = board.store.get(a)!;
    const sb = board.store.get(b)!;
    const sa1 = board.store.get(a1)!;
    expect(isMindNode(sa) && sa.mind).toEqual({ parent: root, side: "right" });
    expect(isMindNode(sb) && sb.mind.parent).toBe(root);
    expect(isMindNode(sa1) && sa1.mind.parent).toBe(a);
    // Geschwister unter dem Ausgangsknoten, Kind eine Spalte weiter rechts
    expect(sb.y).toBeGreaterThan(sa.y);
    expect(sa1.x).toBeGreaterThan(sa.x + sa.w);
    // Hauptäste bekommen verschiedene Farben, Kinder erben sie
    expect(sa.type === "rect" && sb.type === "rect" && sa.fill !== sb.fill).toBe(true);
    expect(sa1.type === "rect" && sa.type === "rect" && sa1.fill === sa.fill).toBe(true);
    expect(board.getSelection()).toEqual([a1]);
    board.undo();
    expect(board.store.has(a1)).toBe(false);
    expect(board.store.has(b)).toBe(true);
  });

  it("verteilt Hauptäste auf beide Seiten", () => {
    const board = boardWithSizer();
    const root = board.createMindRoot({ x: 0, y: 0 });
    const sides = [1, 2, 3, 4].map(() => {
      const s = board.store.get(board.addMindNode(root, "child")!);
      return isMindNode(s) ? s.mind.side : undefined;
    });
    expect(sides.filter((s) => s === "left")).toHaveLength(2);
    const left = board.addMindNode(root, "child", "left")!;
    expect(board.store.get(left)!.x).toBeLessThan(board.store.get(root)!.x);
  });

  it("Text verändert die Größe; das Layout rückt nach", () => {
    const board = boardWithSizer();
    const root = board.createMindRoot({ x: 0, y: 0 });
    const a = board.addMindNode(root, "child")!;
    const a1 = board.addMindNode(a, "child")!;
    const before = board.store.get(a1)!.x;
    board.store.transact(() => {
      board.store.update(a, { text: "ein langer Ast mit viel Text" });
      board.relayoutMind(root, {
        override: new Map([[a, { text: "ein langer Ast mit viel Text" }]]),
      });
    });
    expect(board.store.get(a1)!.x).toBeGreaterThan(before);
  });

  it("Löschen nimmt den Teilbaum mit und schließt die Lücke", () => {
    const board = boardWithSizer();
    const root = board.createMindRoot({ x: 0, y: 0 });
    const a = board.addMindNode(root, "child", "right")!;
    const b = board.addMindNode(a, "sibling")!;
    const c = board.addMindNode(b, "sibling")!;
    const b1 = board.addMindNode(b, "child")!;
    const yC = board.store.get(c)!.y;
    board.deleteShapes([b]);
    expect(board.store.has(b1)).toBe(false);
    expect(board.store.get(c)!.y).toBeLessThan(yC);
    expect(boxesIntersect(box(board.store.get(a)!), box(board.store.get(c)!))).toBe(false);
  });

  it("Verschieben der Wurzel nimmt den Baum mit", () => {
    const board = boardWithSizer();
    const root = board.createMindRoot({ x: 0, y: 0 });
    const a = board.addMindNode(root, "child")!;
    const x = board.store.get(a)!.x;
    board.translate([root], 100, 0);
    expect(board.store.get(a)!.x).toBe(x + 100);
  });

  it("Kopie eines Astes ohne Wurzel wird eine eigene Mindmap", () => {
    const board = boardWithSizer();
    const root = board.createMindRoot({ x: 0, y: 0 });
    const a = board.addMindNode(root, "child")!;
    board.addMindNode(a, "child");
    board.select([a]);
    const text = board.copySelected()!;
    expect(board.paste(text)).toBe(true);
    const pasted = board.getSelection().map((id) => board.store.get(id)!);
    const copyRoot = pasted.find((s) => isMindNode(s) && s.mind.parent === null);
    expect(copyRoot).toBeDefined();
    expect(board.mindDescendants(copyRoot!.id)).toHaveLength(1);
  });
});
