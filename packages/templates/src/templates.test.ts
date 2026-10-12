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
