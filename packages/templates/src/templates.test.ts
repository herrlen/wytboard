import { Board, isBound, shapeSchema, type Shape } from "@wytboard/canvas";
import { TECH_LIMITS } from "@wytboard/shared";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { TEMPLATE_CATEGORIES, TEMPLATES, findTemplate } from "./index.js";

const contains = (f: Shape, s: Shape) => {
  const cx = s.x + s.w / 2;
  const cy = s.y + s.h / 2;
  return cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h;
};

describe("Startvorlagen", () => {
  it("gibt es 20, mit eindeutigen Kennungen und bekannten Kategorien", () => {
    expect(TEMPLATES).toHaveLength(20);
    expect(new Set(TEMPLATES.map((t) => t.slug)).size).toBe(20);
    for (const t of TEMPLATES) {
      expect(TEMPLATE_CATEGORIES).toContain(t.category);
      expect(t.slug).toMatch(/^[a-z0-9-]+$/);
      expect(findTemplate(t.slug)).toBe(t);
    }
  });

  it.each(TEMPLATES.map((t) => [t.slug, t] as const))("%s ergibt gültige Formen", (_, t) => {
    const shapes = t.build();
    expect(shapes.length).toBeGreaterThan(0);
    expect(shapes.length).toBeLessThanOrEqual(TECH_LIMITS.clipboardMaxShapes);
    const ids = new Set(shapes.map((s) => s.id));
    expect(ids.size).toBe(shapes.length);
    for (const s of shapes) {
      expect(shapeSchema.safeParse(s).success, `${t.slug}/${s.id}`).toBe(true);
      // Verweise zeigen nur auf Formen derselben Vorlage
      if (s.parentId) {
        const parent = shapes.find((p) => p.id === s.parentId);
        expect(parent?.type).toBe("frame");
        expect(contains(parent!, s)).toBe(true);
      }
      if (s.type === "connector") {
        for (const end of [s.start, s.end]) {
          if (isBound(end)) expect(ids.has(end.shapeId)).toBe(true);
        }
      }
    }
  });

  it("lässt sich in ein Board einfügen; Frames behalten ihren Inhalt", () => {
    const board = new Board(new Y.Doc());
    const retro = findTemplate("retro")!;
    const shapes = retro.build();
    const ids = board.insertShapes(shapes);
    expect(ids.length).toBeGreaterThan(0);
    const all = board.store.sorted();
    expect(all).toHaveLength(shapes.length);
    const frames = all.filter((s) => s.type === "frame");
    expect(frames.map((f) => f.type === "frame" && f.name)).toEqual([
      "Was lief gut?",
      "Was können wir verbessern?",
      "Maßnahmen",
    ]);
    for (const f of frames) expect(all.some((s) => s.parentId === f.id)).toBe(true);
  });
});

describe("Vorlagen mit echten Objekten (Sprint 4b)", () => {
  it("Kanban ist ein Kanban-Board mit Karten in Spalten", () => {
    const shapes = findTemplate("kanban")!.build();
    const board = shapes.find((s) => s.type === "frame" && s.kanban);
    expect(board?.type === "frame" && board.kanban?.columns.map((c) => c.name)).toEqual([
      "Backlog",
      "To Do",
      "In Arbeit",
      "Erledigt",
    ]);
    const cards = shapes.filter((s) => s.type === "sticky" && s.parentId === board!.id);
    expect(cards).toHaveLength(6);
    for (const c of cards) expect(c.type === "sticky" && c.column).toBeTruthy();
  });

  it("Mindmap besteht aus Knoten eines Baums ohne Überlappung", () => {
    const shapes = findTemplate("mindmap")!.build();
    const nodes = shapes.filter((s) => s.type === "rect" && s.mind);
    expect(nodes.filter((s) => s.type === "rect" && s.mind?.parent === null)).toHaveLength(1);
    expect(nodes.length).toBe(1 + 4 + 6);
    for (let i = 0; i < nodes.length; i++)
      for (let j = i + 1; j < nodes.length; j++) {
        const [a, b] = [nodes[i]!, nodes[j]!];
        expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(
          false,
        );
      }
    // Im Board bleibt der Baum erhalten
    const board = new Board(new Y.Doc());
    board.insertShapes(shapes);
    const root = board.store.allMindNodes().find((n) => n.mind.parent === null)!;
    expect(board.mindDescendants(root.id)).toHaveLength(10);
  });

  it("Flussdiagramm hat eine Raute und beschriftete Pfeile", () => {
    const shapes = findTemplate("flowchart")!.build();
    expect(shapes.some((s) => s.type === "diamond")).toBe(true);
    const labels = shapes.flatMap((s) => (s.type === "connector" && s.label ? [s.label] : []));
    expect(labels.sort()).toEqual(["ja", "nein"]);
  });
});
