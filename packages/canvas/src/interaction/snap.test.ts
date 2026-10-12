import { describe, expect, it } from "vitest";
import { snapBox } from "./snap.js";

describe("Einrasten", () => {
  const target = { minX: 100, minY: 0, maxX: 200, maxY: 100 };

  it("rastet linke Kante an rechter Kante ein und liefert eine Hilfslinie", () => {
    const moving = { minX: 203, minY: 300, maxX: 253, maxY: 350 };
    const r = snapBox(moving, [target], 6);
    expect(r.dx).toBe(-3);
    expect(r.dy).toBe(0);
    expect(r.guides).toContainEqual({ axis: "x", pos: 200, from: 0, to: 350 });
  });

  it("rastet Mitte an Mitte ein", () => {
    const moving = { minX: 126, minY: 500, maxX: 176, maxY: 520 };
    expect(snapBox(moving, [target], 6).dx).toBe(-1);
  });

  it("ignoriert Ziele außerhalb der Schwelle, nutzt dann das Raster", () => {
    const moving = { minX: 33, minY: 507, maxX: 43, maxY: 517 };
    expect(snapBox(moving, [target], 2)).toMatchObject({ dx: 0, dy: 0, guides: [] });
    const g = snapBox(moving, [target], 2, 20);
    expect(g.dx).toBe(7);
    expect(g.dy).toBe(-7);
  });
});
