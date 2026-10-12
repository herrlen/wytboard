import { describe, expect, it } from "vitest";
import type { Shape } from "../model/shape.js";
import { boxContains, boxesIntersect, unionBoxes } from "./box.js";
import { hitTestShape, shapeBounds, toLocal, toWorld } from "./shape.js";
import { distToSegment, normalizeAngle, rotate } from "./vec.js";

const base: Shape = {
  id: "s",
  type: "rect",
  x: 0,
  y: 0,
  w: 100,
  h: 50,
  rotation: 0,
  index: "a0",
  fill: "fill",
  stroke: "stroke",
  strokeWidth: 2,
};

describe("Vektoren", () => {
  it("dreht um einen Ursprung", () => {
    const p = rotate({ x: 10, y: 0 }, Math.PI / 2, { x: 0, y: 0 });
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(10);
  });

  it("misst den Abstand zu einer Strecke", () => {
    expect(distToSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(3);
    expect(distToSegment({ x: -4, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5);
  });

  it("normalisiert Winkel", () => {
    expect(normalizeAngle(3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(normalizeAngle(-Math.PI / 2 - 2 * Math.PI)).toBeCloseTo(-Math.PI / 2);
  });
});

describe("Rahmen", () => {
  it("schneidet, enthält und vereinigt", () => {
    const a = { minX: 0, minY: 0, maxX: 10, maxY: 10 };
    const b = { minX: 5, minY: 5, maxX: 20, maxY: 20 };
    expect(boxesIntersect(a, b)).toBe(true);
    expect(boxContains(b, a)).toBe(false);
    expect(boxContains({ minX: -1, minY: -1, maxX: 11, maxY: 11 }, a)).toBe(true);
    expect(unionBoxes([a, b])).toEqual({ minX: 0, minY: 0, maxX: 20, maxY: 20 });
  });
});

describe("Formgeometrie", () => {
  it("rechnet lokal ↔ Welt mit Drehung um die Mitte", () => {
    const s = { ...base, x: 10, y: 20, rotation: Math.PI / 3 };
    const local = { x: 13, y: 42 };
    const back = toLocal(s, toWorld(s, local));
    expect(back.x).toBeCloseTo(13);
    expect(back.y).toBeCloseTo(42);
  });

  it("Bounds einer um 90° gedrehten Form tauschen Breite und Höhe", () => {
    const b = shapeBounds({ ...base, rotation: Math.PI / 2, strokeWidth: 0 });
    expect(b.maxX - b.minX).toBeCloseTo(50);
    expect(b.maxY - b.minY).toBeCloseTo(100);
    expect((b.minX + b.maxX) / 2).toBeCloseTo(50);
  });

  it("trifft gefüllte Rechtecke innen, ungefüllte nur am Rand", () => {
    expect(hitTestShape(base, { x: 50, y: 25 }, 0)).toBe(true);
    expect(hitTestShape(base, { x: 150, y: 25 }, 0)).toBe(false);
    const hollow = { ...base, fill: "none" as const };
    expect(hitTestShape(hollow, { x: 50, y: 25 }, 2)).toBe(false);
    expect(hitTestShape(hollow, { x: 1, y: 25 }, 2)).toBe(true);
  });

  it("trifft Ellipsen nicht in den Ecken", () => {
    const e = { ...base, type: "ellipse" as const, w: 100, h: 100 };
    expect(hitTestShape(e, { x: 50, y: 50 }, 0)).toBe(true);
    expect(hitTestShape(e, { x: 3, y: 3 }, 0)).toBe(false);
  });

  it("trifft Linien mit Toleranz", () => {
    const l: Shape = {
      ...base,
      type: "line",
      fill: "none",
      points: [
        [0, 0],
        [100, 50],
      ],
    };
    expect(hitTestShape(l, { x: 50, y: 25 }, 0)).toBe(true);
    expect(hitTestShape(l, { x: 50, y: 30 }, 4)).toBe(true);
    expect(hitTestShape(l, { x: 50, y: 45 }, 4)).toBe(false);
  });

  it("gedrehte Rechtecke werden in lokalen Koordinaten getroffen", () => {
    const s = { ...base, w: 200, h: 10, rotation: Math.PI / 2 };
    // Mitte (100, 5); nach 90° Drehung reicht die Form senkrecht von y=-95 bis y=105
    expect(hitTestShape(s, { x: 100, y: -80 }, 0)).toBe(true);
    expect(hitTestShape(s, { x: 180, y: 5 }, 0)).toBe(false);
  });
});
