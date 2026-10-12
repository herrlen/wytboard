import { describe, expect, it } from "vitest";
import { connector, draw, rect } from "../__fixtures__/shapes.js";
import { shapeCenter, type Lookup } from "../geometry/shape.js";
import {
  frameOf,
  handlePosition,
  resizeGroup,
  resizeLocal,
  resizeSingle,
  rotateShapes,
  translatePatch,
} from "./transform.js";

const none: Lookup = () => undefined;
const bound = { shapeId: "x", ax: 0.5, ay: 0.5, float: true, x: 0, y: 0 };

describe("Skalieren", () => {
  it("zieht die Ecke unten rechts", () => {
    expect(resizeSingle(rect(), "se", { x: 150, y: 80 }, false)).toEqual({
      x: 0,
      y: 0,
      w: 150,
      h: 80,
    });
  });

  it("zieht die Ecke oben links, gegenüberliegende Ecke bleibt", () => {
    expect(resizeSingle(rect(), "nw", { x: -20, y: -10 }, false)).toEqual({
      x: -20,
      y: -10,
      w: 120,
      h: 60,
    });
  });

  it("hält mit Shift das Seitenverhältnis", () => {
    const p = resizeSingle(rect(), "se", { x: 200, y: 60 }, true);
    expect(p.w).toBeCloseTo(200);
    expect(p.h).toBeCloseTo(100);
  });

  it("spiegelt beim Überziehen und normalisiert den Rahmen", () => {
    expect(resizeLocal(100, 50, "e", { x: -40, y: 0 }, false).x1).toBe(-40);
    expect(resizeSingle(rect(), "e", { x: -40, y: 25 }, false)).toMatchObject({ x: -40, w: 40 });
  });

  it("skaliert gedrehte Formen in deren eigenem Koordinatensystem", () => {
    const rotated = rect({ rotation: Math.PI / 2 });
    const se = handlePosition(frameOf([rotated], none)!, "se");
    const p = resizeSingle(rotated, "se", { x: se.x, y: se.y + 10 }, false);
    expect(p.w).toBeCloseTo(110);
    expect(p.h).toBeCloseTo(50);
  });

  it("skaliert Gruppen relativ zum gemeinsamen Rahmen", () => {
    const a = rect({ id: "a" });
    const b = rect({ id: "b", x: 100, y: 50 });
    const frame = frameOf([a, b], none)!;
    expect(frame).toMatchObject({ w: 200, h: 100 });
    const patches = resizeGroup([a, b], frame, "se", { x: 400, y: 200 }, false);
    expect(patches.get("a")).toMatchObject({ x: 0, y: 0, w: 200, h: 100 });
    expect(patches.get("b")).toMatchObject({ x: 200, y: 100, w: 200, h: 100 });
  });

  it("skaliert Freihand-Punkte mit", () => {
    const p = resizeSingle(draw(), "se", { x: 200, y: 20 }, false);
    expect(p.points).toEqual([
      [0, 0, 0.5],
      [100, 20, 0.5],
      [200, 0, 0.5],
    ]);
  });

  it("Gruppen: freie Konnektor-Enden werden mitskaliert, angedockte bleiben", () => {
    const a = rect({ id: "a" });
    const c = connector({ x: 100, y: 50 }, bound, { id: "c" });
    const frame = frameOf([a], none)!;
    const patches = resizeGroup([a, c], frame, "se", { x: 200, y: 100 }, false);
    expect(patches.get("c")).toEqual({ start: { x: 200, y: 100 }, end: bound });
  });
});

describe("Verschieben und Drehen", () => {
  it("verschiebt Formen und freie Konnektor-Enden", () => {
    expect(translatePatch(rect(), 5, 7)).toEqual({ x: 5, y: 7 });
    expect(translatePatch(connector({ x: 1, y: 1 }, bound), 5, 7)).toEqual({
      start: { x: 6, y: 8 },
      end: bound,
    });
  });

  it("dreht um die Rahmenmitte und rastet mit Shift auf 15° ein", () => {
    const r = rect();
    const c = shapeCenter(r);
    const start = Math.atan2(-1, 0);
    const p = rotateShapes([r], c, start, { x: c.x + 10, y: c.y - 9 }, true);
    expect(p.get("r")!.rotation).toBeCloseTo(Math.PI / 4);
  });

  it("dreht Gruppen: Mittelpunkte wandern mit", () => {
    const a = rect({ id: "a", x: -150, y: -25 });
    const b = rect({ id: "b", x: 50, y: -25 });
    const p = rotateShapes([a, b], { x: 0, y: 0 }, 0, { x: 0, y: 10 }, false);
    const pb = p.get("b")!;
    expect(pb.rotation).toBeCloseTo(Math.PI / 2);
    expect(pb.x! + 50).toBeCloseTo(0);
    expect(pb.y! + 25).toBeCloseTo(100);
  });
});
