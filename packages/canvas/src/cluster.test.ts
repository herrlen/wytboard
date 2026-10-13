import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { sticky, strip } from "./__fixtures__/shapes.js";
import { Board } from "./board.js";
import { boxesIntersect } from "./geometry/box.js";

describe("In Frames ordnen (KI-Clustern)", () => {
  it("legt benannte Frames an, ordnet die Formen hinein – ein Undo-Schritt", () => {
    const board = new Board(new Y.Doc());
    const ids = board.createShapes(
      Array.from({ length: 7 }, (_, i) => strip(sticky({ x: i * 37, y: (i % 3) * 51 }))),
    );
    const frames = board.arrangeInFrames([
      { title: "Technik", ids: ids.slice(0, 4) },
      { title: "Team", ids: ids.slice(4) },
      { title: "Leer", ids: ["gibt-es-nicht"] },
    ]);
    expect(frames).toHaveLength(2);
    expect(
      frames.map((id) => board.store.get(id)).map((f) => f?.type === "frame" && f.name),
    ).toEqual(["Technik", "Team"]);
    for (const id of ids.slice(0, 4)) expect(board.store.get(id)!.parentId).toBe(frames[0]);
    // Keine Überlappung der Stickies und Frames untereinander
    const box = (id: string) => {
      const s = board.store.get(id)!;
      return { minX: s.x, minY: s.y, maxX: s.x + s.w - 1, maxY: s.y + s.h - 1 };
    };
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++)
        expect(boxesIntersect(box(ids[i]!), box(ids[j]!))).toBe(false);
    expect(boxesIntersect(box(frames[0]!), box(frames[1]!))).toBe(false);
    board.undo();
    expect(board.store.has(frames[0]!)).toBe(false);
    expect(board.store.get(ids[1]!)!.x).toBe(37);
  });
});

describe("In Frames ordnen aus bestehenden Frames", () => {
  it("legt die Gruppen rechts neben die alten Frames", () => {
    const board = new Board(new Y.Doc());
    const [f] = board.createShapes([
      { type: "frame", name: "Alt", x: 0, y: 0, w: 500, h: 300, rotation: 0 },
    ]);
    const ids = board.createShapes([
      strip(sticky({ x: 20, y: 20, w: 100, h: 100 })),
      strip(sticky({ x: 200, y: 20, w: 100, h: 100 })),
    ]);
    board.reparent(ids);
    const [g] = board.arrangeInFrames([{ title: "Neu", ids }]);
    expect(board.store.get(g!)!.x).toBeGreaterThan(500);
    expect(board.store.get(ids[0]!)!.parentId).toBe(g);
    expect(board.store.has(f!)).toBe(true);
  });
});
