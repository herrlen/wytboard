import { Board, createBoardDoc, encodeChanges } from "@wytboard/canvas";
import { TEMPLATES } from "@wytboard/templates";
import { describe, expect, it } from "vitest";
import { copyDocument, emptyDocument, templateDocument } from "./board-content";

const shapesOf = (state: Uint8Array) => {
  const board = new Board(createBoardDoc(state));
  const shapes = board.store.sorted();
  board.destroy();
  return shapes;
};

describe("Board-Inhalte auf dem Server", () => {
  it("erzeugt für jede Startvorlage ein ladbares Dokument", () => {
    for (const t of TEMPLATES) {
      const state = templateDocument(t.slug)!;
      expect(shapesOf(state)).toHaveLength(t.build().length);
    }
    expect(templateDocument("gibt-es-nicht")).toBeNull();
    expect(shapesOf(emptyDocument())).toEqual([]);
  });

  it("tauscht beim Kopieren die Bild-IDs aus", () => {
    const source = createBoardDoc();
    const board = new Board(source);
    const oldId = crypto.randomUUID();
    const newId = crypto.randomUUID();
    board.createShapes([
      { type: "image", assetId: oldId, x: 0, y: 0, w: 10, h: 10, rotation: 0 },
      { type: "sticky", color: "yellow", text: "bleibt", x: 20, y: 0, w: 10, h: 10, rotation: 0 },
    ]);
    const state = copyDocument(encodeChanges(source), new Map([[oldId, newId]]));
    const shapes = shapesOf(state);
    expect(shapes.find((s) => s.type === "image")).toMatchObject({ assetId: newId });
    expect(shapes.find((s) => s.type === "sticky")).toMatchObject({ text: "bleibt" });
  });
});
