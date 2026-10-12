import { describe, expect, it } from "vitest";
import { connector, diamond, rect } from "../__fixtures__/shapes.js";
import { shapeSchema, type Shape } from "../model/shape.js";
import {
  clipToOutline,
  connectorPath,
  headBase,
  hitTestShape,
  labelBox,
  pointOnPath,
  shapeBounds,
  type Lookup,
} from "./shape.js";

const lookupOf =
  (...shapes: Shape[]): Lookup =>
  (id) =>
    shapes.find((s) => s.id === id);
const none: Lookup = () => undefined;

describe("Kurven", () => {
  const curve = connector({ x: 0, y: 0 }, { x: 200, y: 100 }, { route: "curve" });

  it("gerade Linien haben keine Kontrollpunkte", () => {
    const p = connectorPath(connector({ x: 0, y: 0 }, { x: 10, y: 0 }), none);
    expect(p.c1).toBeNull();
    expect(pointOnPath(p, 0.5)).toEqual({ x: 5, y: 0 });
  });

  it("verlässt freie Enden entlang der dominanten Achse", () => {
    const p = connectorPath(curve, none);
    expect(p.c1!.y).toBe(0);
    expect(p.c1!.x).toBeGreaterThan(0);
    expect(p.c2!.y).toBe(100);
    expect(p.c2!.x).toBeLessThan(200);
  });

  it("verlässt feste Anker auf ihrer Seite", () => {
    const box = rect({ id: "a", x: 0, y: 0, w: 100, h: 50 });
    const c = connector(
      { shapeId: "a", ax: 0.5, ay: 1, float: false, x: 50, y: 50 },
      { x: 300, y: 60 },
      { route: "curve" },
    );
    const p = connectorPath(c, lookupOf(box));
    expect(p.c1!.x).toBe(50);
    expect(p.c1!.y).toBeGreaterThan(50);
  });

  it("geht durch Start- und Endpunkt und liegt im Rahmen", () => {
    const p = connectorPath(curve, none);
    expect(pointOnPath(p, 0)).toEqual(p.a);
    expect(pointOnPath(p, 1)).toEqual(p.b);
    const b = shapeBounds(curve, none);
    for (let t = 0; t <= 1; t += 0.1) {
      const q = pointOnPath(p, t);
      expect(q.x).toBeGreaterThanOrEqual(b.minX);
      expect(q.x).toBeLessThanOrEqual(b.maxX);
      expect(q.y).toBeGreaterThanOrEqual(b.minY);
      expect(q.y).toBeLessThanOrEqual(b.maxY);
    }
  });

  it("trifft die Kurve, nicht die Gerade dazwischen", () => {
    const mid = pointOnPath(connectorPath(curve, none), 0.5);
    expect(hitTestShape(curve, mid, 2, none)).toBe(true);
    // Auf der Kurve bei t=0.2 liegt y nahe 0, auf der Geraden bei 20
    expect(hitTestShape(curve, { x: 40, y: 20 }, 2, none)).toBe(false);
  });

  it("richtet die Pfeilspitze an der Tangente aus", () => {
    const p = connectorPath(curve, none);
    expect(headBase(p, "end")).toEqual(p.c2);
    expect(headBase(connectorPath(connector({ x: 0, y: 0 }, { x: 9, y: 0 }), none), "end")).toEqual(
      {
        x: 0,
        y: 0,
      },
    );
  });
});

describe("Beschriftung", () => {
  it("liegt mittig und zählt zum Rahmen und Treffer", () => {
    const c = connector({ x: 0, y: 0 }, { x: 0, y: 10 }, { label: "eine lange Beschriftung" });
    const box = labelBox(c, none)!;
    expect((box.minX + box.maxX) / 2).toBeCloseTo(0);
    expect(shapeBounds(c, none).maxX).toBeGreaterThanOrEqual(box.maxX);
    expect(hitTestShape(c, { x: box.maxX - 2, y: 5 }, 1, none)).toBe(true);
    expect(labelBox(connector({ x: 0, y: 0 }, { x: 1, y: 1 }), none)).toBeNull();
  });
});

describe("Raute", () => {
  const d = diamond({ x: 0, y: 0, w: 100, h: 100, fill: "none" });

  it("trifft nur innerhalb der Raute bzw. am Rand", () => {
    expect(hitTestShape({ ...d, fill: "fill" }, { x: 50, y: 50 }, 1, none)).toBe(true);
    expect(hitTestShape({ ...d, fill: "fill" }, { x: 5, y: 5 }, 1, none)).toBe(false);
    expect(hitTestShape(d, { x: 50, y: 50 }, 1, none)).toBe(false);
    expect(hitTestShape(d, { x: 25, y: 25 }, 2, none)).toBe(true);
  });

  it("schneidet Konnektoren am Umriss", () => {
    const p = clipToOutline(d, { x: 200, y: 200 });
    expect(p.x).toBeCloseTo(75);
    expect(p.y).toBeCloseTo(75);
  });
});

describe("Schema", () => {
  it("akzeptiert neue Felder und alte Formen ohne sie", () => {
    const c = connector({ x: 0, y: 0 }, { x: 1, y: 1 });
    expect(shapeSchema.safeParse(c).success).toBe(true);
    expect(shapeSchema.safeParse({ ...c, label: "ja", dash: true, route: "curve" }).success).toBe(
      true,
    );
    expect(shapeSchema.safeParse({ ...c, route: "zickzack" }).success).toBe(false);
    expect(shapeSchema.safeParse(diamond()).success).toBe(true);
    expect(shapeSchema.safeParse(rect({ mind: { parent: null } })).success).toBe(true);
  });
});
