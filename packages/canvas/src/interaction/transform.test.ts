import { describe, expect, it } from "vitest";
import { lineWorldPoints, shapeCenter } from "../geometry/shape.js";
import type { Shape } from "../model/shape.js";
import {
  frameOf,
  handlePosition,
  lineFromPoints,
  moveLineEnd,
  resizeGroup,
  resizeLocal,
  resizeSingle,
  rotateShapes,
} from "./transform.js";

const rect: Shape = {
  id: "r",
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

describe("Skalieren", () => {
  it("zieht die Ecke unten rechts", () => {
    expect(resizeSingle(rect, "se", { x: 150, y: 80 }, false)).toEqual({
      x: 0,
      y: 0,
      w: 150,
      h: 80,
    });
  });

  it("zieht die Ecke oben links, gegenüberliegende Ecke bleibt", () => {
    const p = resizeSingle(rect, "nw", { x: -20, y: -10 }, false);
    expect(p).toEqual({ x: -20, y: -10, w: 120, h: 60 });
  });

  it("hält mit Shift das Seitenverhältnis", () => {
    const p = resizeSingle(rect, "se", { x: 200, y: 60 }, true);
    expect(p.w).toBeCloseTo(200);
    expect(p.h).toBeCloseTo(100);
  });

  it("spiegelt beim Überziehen und normalisiert den Rahmen", () => {
    const b = resizeLocal(100, 50, "e", { x: -40, y: 0 }, false);
    expect(b.x1).toBe(-40);
    const p = resizeSingle(rect, "e", { x: -40, y: 25 }, false);
    expect(p).toMatchObject({ x: -40, w: 40 });
  });

  it("skaliert gedrehte Formen in deren eigenem Koordinatensystem", () => {
    const rotated = { ...rect, rotation: Math.PI / 2 };
    const frame = frameOf([rotated])!;
    const se = handlePosition(frame, "se");
    // Griff um 10 lokale Einheiten nach außen ziehen (lokal +x ist nach der Drehung Welt +y)
    const p = resizeSingle(rotated, "se", { x: se.x, y: se.y + 10 }, false);
    expect(p.w).toBeCloseTo(110);
    expect(p.h).toBeCloseTo(50);
  });

  it("skaliert Gruppen relativ zum gemeinsamen Rahmen", () => {
    const a = { ...rect, id: "a" };
    const b = { ...rect, id: "b", x: 100, y: 50 };
    const frame = frameOf([a, b])!;
    expect(frame).toMatchObject({ w: 200, h: 100 });
    const patches = resizeGroup([a, b], frame, "se", { x: 400, y: 200 }, false);
    expect(patches.get("a")).toMatchObject({ x: 0, y: 0, w: 200, h: 100 });
    expect(patches.get("b")).toMatchObject({ x: 200, y: 100, w: 200, h: 100 });
  });

  it("skaliert Linienpunkte mit", () => {
    const line: Shape = {
      ...rect,
      type: "line",
      ...lineFromPoints({ x: 0, y: 0 }, { x: 100, y: 50 }),
    };
    const p = resizeSingle(line, "se", { x: 200, y: 100 }, false);
    expect(p.points).toEqual([
      [0, 0],
      [200, 100],
    ]);
  });
});

describe("Drehen", () => {
  it("dreht um die Rahmenmitte und rastet mit Shift auf 15° ein", () => {
    const c = shapeCenter(rect);
    const start = Math.atan2(-1, 0); // Zeiger direkt über der Mitte
    const p = rotateShapes([rect], c, start, { x: c.x + 10, y: c.y - 9 }, true);
    expect(p.get("r")!.rotation).toBeCloseTo(Math.PI / 4);
  });

  it("dreht Gruppen: Mittelpunkte wandern mit", () => {
    const a = { ...rect, id: "a", x: -150, y: -25 };
    const b = { ...rect, id: "b", x: 50, y: -25 };
    const p = rotateShapes([a, b], { x: 0, y: 0 }, 0, { x: 0, y: 10 }, false);
    const pb = p.get("b")!;
    expect(pb.rotation).toBeCloseTo(Math.PI / 2);
    expect(pb.x! + 50).toBeCloseTo(0);
    expect(pb.y! + 25).toBeCloseTo(100);
  });
});

describe("Linien", () => {
  it("verschiebt einen Endpunkt, der andere bleibt", () => {
    const line: Shape = {
      ...rect,
      type: "line",
      ...lineFromPoints({ x: 10, y: 10 }, { x: 50, y: 30 }),
    };
    const moved = { ...line, ...moveLineEnd(line, 1, { x: -20, y: 70 }) };
    const [a, b] = lineWorldPoints(moved);
    expect(a).toEqual({ x: 10, y: 10 });
    expect(b).toEqual({ x: -20, y: 70 });
  });
});
