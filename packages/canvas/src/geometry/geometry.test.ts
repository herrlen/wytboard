import { describe, expect, it } from "vitest";
import { connector, draw, ellipse, frame, rect } from "../__fixtures__/shapes.js";
import type { Shape } from "../model/shape.js";
import { boxContains, boxesIntersect, unionBoxes } from "./box.js";
import {
  clipToOutline,
  connectorPoints,
  hitTestShape,
  shapeBounds,
  toLocal,
  toWorld,
  type Lookup,
} from "./shape.js";
import { distToSegment, normalizeAngle, rotate } from "./vec.js";

const none: Lookup = () => undefined;
const lookupOf =
  (...shapes: Shape[]): Lookup =>
  (id) =>
    shapes.find((s) => s.id === id);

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
    const s = rect({ x: 10, y: 20, rotation: Math.PI / 3 });
    const back = toLocal(s, toWorld(s, { x: 13, y: 42 }));
    expect(back.x).toBeCloseTo(13);
    expect(back.y).toBeCloseTo(42);
  });

  it("Bounds einer um 90° gedrehten Form tauschen Breite und Höhe", () => {
    const b = shapeBounds(rect({ rotation: Math.PI / 2, strokeWidth: 0 }), none);
    expect(b.maxX - b.minX).toBeCloseTo(50);
    expect(b.maxY - b.minY).toBeCloseTo(100);
    expect((b.minX + b.maxX) / 2).toBeCloseTo(50);
  });

  it("trifft gefüllte Rechtecke innen, ungefüllte nur am Rand", () => {
    expect(hitTestShape(rect(), { x: 50, y: 25 }, 0, none)).toBe(true);
    expect(hitTestShape(rect(), { x: 150, y: 25 }, 0, none)).toBe(false);
    const hollow = rect({ fill: "none" });
    expect(hitTestShape(hollow, { x: 50, y: 25 }, 2, none)).toBe(false);
    expect(hitTestShape(hollow, { x: 1, y: 25 }, 2, none)).toBe(true);
    // Mit Text ist auch eine ungefüllte Form innen klickbar
    expect(hitTestShape(rect({ fill: "none", text: "x" }), { x: 50, y: 25 }, 2, none)).toBe(true);
  });

  it("trifft Ellipsen nicht in den Ecken", () => {
    const e = ellipse({ w: 100, h: 100 });
    expect(hitTestShape(e, { x: 50, y: 50 }, 0, none)).toBe(true);
    expect(hitTestShape(e, { x: 3, y: 3 }, 0, none)).toBe(false);
  });

  it("trifft Frames nur am Rand – innen bleibt Platz zum Aufziehen", () => {
    const f = frame();
    expect(hitTestShape(f, { x: 200, y: 150 }, 4, none)).toBe(false);
    expect(hitTestShape(f, { x: 2, y: 150 }, 4, none)).toBe(true);
  });

  it("trifft Freihand-Striche entlang der Linie", () => {
    const d = draw();
    expect(hitTestShape(d, { x: 25, y: 5 }, 2, none)).toBe(true);
    expect(hitTestShape(d, { x: 50, y: -8 }, 2, none)).toBe(false);
  });
});

describe("Konnektoren", () => {
  it("freie Enden liegen dort, wo sie gespeichert sind", () => {
    const c = connector({ x: 0, y: 0 }, { x: 100, y: 50 });
    expect(connectorPoints(c, none)).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 50 },
    ]);
    expect(hitTestShape(c, { x: 50, y: 25 }, 1, none)).toBe(true);
    expect(hitTestShape(c, { x: 50, y: 40 }, 1, none)).toBe(false);
  });

  it("schwebende Enden sitzen am Rand der Form, Richtung Gegenseite", () => {
    const target = rect({ id: "t", x: 100, y: 0, w: 100, h: 100 });
    const c = connector(
      { x: 0, y: 50 },
      { shapeId: "t", ax: 0.5, ay: 0.5, float: true, x: 150, y: 50 },
    );
    const [, b] = connectorPoints(c, lookupOf(target));
    expect(b.x).toBeCloseTo(100);
    expect(b.y).toBeCloseTo(50);
  });

  it("feste Anker folgen der Form", () => {
    const target = rect({ id: "t", x: 300, y: 300, w: 100, h: 100 });
    const c = connector({ x: 0, y: 0 }, { shapeId: "t", ax: 0.5, ay: 0, float: false, x: 0, y: 0 });
    expect(connectorPoints(c, lookupOf(target))[1]).toEqual({ x: 350, y: 300 });
  });

  it("fehlt die Zielform, gilt die letzte bekannte Position", () => {
    const c = connector(
      { x: 0, y: 0 },
      { shapeId: "weg", ax: 0.5, ay: 0.5, float: true, x: 7, y: 9 },
    );
    expect(connectorPoints(c, none)[1]).toEqual({ x: 7, y: 9 });
  });

  it("Randschnitt an Ellipsen", () => {
    const e = ellipse({ x: -50, y: -50, w: 100, h: 100 });
    const p = clipToOutline(e, { x: 200, y: 0 });
    expect(p.x).toBeCloseTo(50);
    expect(p.y).toBeCloseTo(0);
    // Punkt innen → Mitte
    expect(clipToOutline(e, { x: 10, y: 0 })).toEqual({ x: 0, y: 0 });
  });
});
