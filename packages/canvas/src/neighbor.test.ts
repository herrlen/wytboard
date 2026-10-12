import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { connector, frame, rect, sticky, strip } from "./__fixtures__/shapes.js";
import { Board, NEIGHBOR_GAP, neighborPosition } from "./board.js";

const free = () => false;

describe("Nachbar-Sticky", () => {
  it("liegt mit festem Abstand in der gewünschten Richtung", () => {
    const s = { x: 0, y: 0, w: 200, h: 200 };
    const step = 200 + NEIGHBOR_GAP;
    expect(neighborPosition(s, "right", free)).toEqual({ x: step, y: 0 });
    expect(neighborPosition(s, "down", free)).toEqual({ x: 0, y: step });
    expect(neighborPosition(s, "left", free)).toEqual({ x: -step, y: 0 });
    expect(neighborPosition(s, "up", free)).toEqual({ x: 0, y: -step });
  });

  it("rückt weiter, solange der Platz belegt ist", () => {
    const s = { x: 0, y: 0, w: 100, h: 100 };
    const taken = (b: { minX: number }) => b.minX < 300;
    expect(neighborPosition(s, "right", taken).x).toBe(360);
  });

  it("übernimmt Farbe, Größe, Autor-Anzeige und Frame; Kanten-Berührung blockiert nicht", () => {
    const board = new Board(new Y.Doc());
    const [f, a] = board.createShapes([
      strip(frame({ x: -50, y: -50, w: 2000, h: 1000 })),
      strip(sticky({ w: 150, h: 150, color: "pink", showAuthor: true })),
    ]);
    board.reparent([a!]);
    // Ein Konnektor und der Frame selbst zählen nicht als belegt
    board.createShapes([strip(connector({ x: 160, y: 10 }, { x: 400, y: 10 }))]);
    const b = board.createNeighborSticky(a!, "right", "user-1")!;
    expect(board.store.get(b)).toMatchObject({
      type: "sticky",
      x: 150 + NEIGHBOR_GAP,
      y: 0,
      w: 150,
      color: "pink",
      text: "",
      authorId: "user-1",
      showAuthor: true,
      parentId: f,
    });
    expect(board.getSelection()).toEqual([b]);

    // Daneben liegt jetzt ein Rechteck – das nächste Sticky weicht aus
    board.createShapes([strip(rect({ x: 2 * (150 + NEIGHBOR_GAP), y: 0, w: 50, h: 50 }))]);
    const c = board.createNeighborSticky(b, "right")!;
    expect(board.store.get(c)?.x).toBe(3 * (150 + NEIGHBOR_GAP));
    expect(board.store.get(c)).not.toHaveProperty("authorId");
  });

  it("ist ein eigener Undo-Schritt und ignoriert andere Formen", () => {
    const board = new Board(new Y.Doc());
    const [a, r] = board.createShapes([strip(sticky()), strip(rect())]);
    const b = board.createNeighborSticky(a!, "down")!;
    expect(board.store.has(b)).toBe(true);
    board.undo();
    expect(board.store.has(b)).toBe(false);
    expect(board.createNeighborSticky(r!, "down")).toBeNull();
  });
});
