import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { connector, draw, frame, rect, sticky, strip } from "./__fixtures__/shapes.js";
import { createBenchShapes } from "./bench.js";
import { Board, PASTE_OFFSET } from "./board.js";
import { connectorPoints } from "./geometry/shape.js";
import { isBound, type ConnectorShape } from "./model/shape.js";

function setup() {
  const board = new Board(new Y.Doc());
  const [a, b, c] = board.createShapes([
    strip(rect({ w: 10, h: 10 })),
    strip(rect({ x: 5, y: 5, w: 10, h: 10 })),
    strip(rect({ x: 100, y: 100, w: 10, h: 10 })),
  ]);
  return { board, a: a!, b: b!, c: c! };
}

const order = (board: Board) => board.store.sorted().map((s) => s.id);
const get = (board: Board, id: string) => board.store.get(id)!;

describe("Board", () => {
  it("legt Formen an, sortiert sie und findet sie räumlich", () => {
    const { board, a, b, c } = setup();
    expect(order(board)).toEqual([a, b, c]);
    expect(
      board.store.search({ minX: 90, minY: 90, maxX: 200, maxY: 200 }).map((s) => s.id),
    ).toEqual([c]);
    expect(board.store.hitTest({ x: 7, y: 7 }, 1)?.id).toBe(b);
  });

  it("aktualisiert Index und Reihenfolge-Cache nach dem Verschieben", () => {
    const { board, a } = setup();
    board.store.sorted();
    board.translate([a], 500, 0);
    expect(board.store.sorted()[0]).toMatchObject({ id: a, x: 500 });
    expect(board.store.hitTest({ x: 505, y: 5 }, 1)?.id).toBe(a);
    expect(board.store.hitTest({ x: 2, y: 2 }, 100)).toBeNull();
  });

  it("löscht die Auswahl und macht es rückgängig", () => {
    const { board, a, b } = setup();
    board.select([a, b]);
    board.deleteSelected();
    expect(board.store.size).toBe(1);
    expect(board.getSelection()).toEqual([]);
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
    board.undo();
    expect(get(board, a).x).toBe(0);
  });

  it("dupliziert mit Versatz oberhalb der Originale", () => {
    const { board, a } = setup();
    board.select([a]);
    board.duplicateSelected();
    const [copy] = board.getSelection();
    expect(copy).not.toBe(a);
    expect(get(board, copy!)).toMatchObject({ x: PASTE_OFFSET, y: PASTE_OFFSET });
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
  });

  it("fügt außerhalb des Sichtbereichs in dessen Mitte ein", () => {
    const { board, c } = setup();
    board.select([c]);
    board.paste(board.copySelected()!, { minX: 1000, minY: 1000, maxX: 1200, maxY: 1200 });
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
      for (const [k, v] of Object.entries({ ...rect(), id: undefined }))
        if (v !== undefined) good.set(k, v);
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

describe("Konnektoren im Board", () => {
  function linked() {
    const board = new Board(new Y.Doc());
    const [a, b] = board.createShapes([
      strip(rect({ x: 0, y: 0, w: 100, h: 100 })),
      strip(rect({ x: 300, y: 0, w: 100, h: 100 })),
    ]);
    const end = (id: string) => ({ shapeId: id, ax: 0.5, ay: 0.5, float: true, x: 0, y: 0 });
    const [c] = board.createShapes([strip(connector(end(a!), end(b!)))]);
    return { board, a: a!, b: b!, c: c! };
  }

  it("wandert mit, wenn eine Zielform verschoben wird – auch im Index", () => {
    const { board, b, c } = linked();
    const con = () => get(board, c) as ConnectorShape;
    expect(connectorPoints(con(), board.store.lookup)[1]).toEqual({ x: 300, y: 50 });
    board.translate([b], 0, 500);
    const [, end] = connectorPoints(con(), board.store.lookup);
    expect(end.y).toBeGreaterThan(400);
    expect(board.store.bounds(c)!.maxY).toBeGreaterThan(500);
  });

  it("löst sich beim Löschen der Zielform und bleibt an der letzten Position", () => {
    const { board, b, c } = linked();
    board.select([b]);
    board.deleteSelected();
    const con = get(board, c) as ConnectorShape;
    expect(isBound(con.end)).toBe(false);
    expect(con.end).toEqual({ x: 300, y: 50 });
    board.undo();
    expect(isBound((get(board, c) as ConnectorShape).end)).toBe(true);
  });

  it("kopiert verbundene Formen samt Verbindung; Enden nach außen werden frei", () => {
    const { board, a, b, c } = linked();
    board.select([a, c]);
    board.duplicateSelected();
    const copies = board.selectedShapes();
    const copyCon = copies.find((s) => s.type === "connector") as ConnectorShape;
    const copyRect = copies.find((s) => s.type === "rect")!;
    expect(isBound(copyCon.start) && copyCon.start.shapeId).toBe(copyRect.id);
    expect(isBound(copyCon.end)).toBe(false);
    expect(copyRect.id).not.toBe(a);
    void b;
  });
});

describe("Frames", () => {
  function framed() {
    const board = new Board(new Y.Doc());
    board.mark();
    const f = board.createShape(strip(frame()));
    const [s] = board.createShapes([strip(sticky({ x: 50, y: 50, w: 100, h: 100 }))]);
    const [d] = board.createShapes([strip(draw({ x: 600, y: 600 }))]);
    board.adoptInto(f);
    return { board, f, s: s!, d: d! };
  }

  it("liegt unter allen anderen Formen und nimmt enthaltene Formen auf", () => {
    const { board, f, s, d } = framed();
    expect(order(board)[0]).toBe(f);
    expect(get(board, s).parentId).toBe(f);
    expect(get(board, d).parentId).toBeUndefined();
  });

  it("nimmt seinen Inhalt beim Verschieben mit", () => {
    const { board, f, s } = framed();
    board.translate([f], 1000, 0);
    expect(get(board, s).x).toBe(1050);
  });

  it("ordnet verschobene Formen dem Frame zu bzw. löst sie", () => {
    const { board, f, s, d } = framed();
    board.translate([s], 2000, 0);
    expect(get(board, s).parentId).toBeUndefined();
    board.translate([d], -500, -500);
    expect(get(board, d).parentId).toBe(f);
  });

  it("löscht seinen Inhalt mit; Undo stellt alles wieder her", () => {
    const { board, f } = framed();
    board.select([f]);
    board.deleteSelected();
    expect(board.store.size).toBe(1);
    board.undo();
    expect(board.store.size).toBe(3);
  });

  it("Kopie eines Frames bringt Kopien des Inhalts mit", () => {
    const { board, f } = framed();
    board.select([f]);
    board.duplicateSelected();
    expect(board.getSelection()).toHaveLength(1);
    const copy = board.getSelection()[0]!;
    expect(board.store.childrenOf(copy)).toHaveLength(1);
    expect(board.store.childrenOf(f)).toHaveLength(1);
  });

  it("wird über seine Titelzeile getroffen, nicht im Inneren", () => {
    const { board, f } = framed();
    expect(board.store.hitTest({ x: 300, y: -10 }, 1)?.id).toBe(f);
    expect(board.store.hitTest({ x: 300, y: 250 }, 1)).toBeNull();
  });
});

describe("Version wiederherstellen", () => {
  it("ersetzt den Inhalt in einem Undo-Schritt und übernimmt nur gültige Formen", async () => {
    const { shapesFromState } = await import("./index.js");
    const source = new Board(new Y.Doc());
    source.store.transact(() => {
      source.store.put(rect({ id: "a", x: 0 }));
      source.store.put(sticky({ id: "b", text: "alt" }));
    });
    const state = Y.encodeStateAsUpdate(source.store.doc);
    // Kaputter Eintrag im Stand wird übergangen
    const broken = new Y.Doc();
    Y.applyUpdate(broken, state);
    broken.getMap("shapes").set("kaputt", new Y.Map());
    const shapes = shapesFromState(Y.encodeStateAsUpdate(broken));
    expect(shapes.map((s) => s.id).sort()).toEqual(["a", "b"]);

    const board = new Board(new Y.Doc());
    board.command(() => {
      board.store.put(rect({ id: "a", x: 500 }));
      board.store.put(rect({ id: "neu" }));
    });
    board.select(["neu", "a"]);
    board.replaceAll(shapes);
    expect(
      board.store
        .sorted()
        .map((s) => s.id)
        .sort(),
    ).toEqual(["a", "b"]);
    expect(board.store.get("a")!.x).toBe(0);
    expect(board.getSelection()).toEqual(["a"]);
    board.undo();
    expect(
      board.store
        .sorted()
        .map((s) => s.id)
        .sort(),
    ).toEqual(["a", "neu"]);
    expect(board.store.get("a")!.x).toBe(500);
  });
});
