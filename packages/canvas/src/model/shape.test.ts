import { describe, expect, it } from "vitest";
import { connector, draw, ellipse, frame, rect, sticky, text } from "../__fixtures__/shapes.js";
import { shapeSchema } from "./shape.js";

describe("Formschema", () => {
  it("akzeptiert jeden Formtyp", () => {
    const end = { shapeId: "r", ax: 0.5, ay: 0, float: false, x: 1, y: 2 };
    const image = { ...rect(), type: "image", assetId: "6f1c7d4e-3b9a-4f5e-8c1d-2a3b4c5d6e7f" };
    for (const s of [
      rect(),
      ellipse(),
      sticky(),
      text(),
      connector(end, { x: 3, y: 4 }),
      draw(),
      frame(),
      image,
    ]) {
      expect(shapeSchema.safeParse(s).success, s.type).toBe(true);
    }
  });

  it("behält angedockte Konnektor-Enden beim Prüfen", () => {
    const end = { shapeId: "r", ax: 0.5, ay: 0, float: false, x: 1, y: 2 };
    const parsed = shapeSchema.parse(connector(end, { x: 0, y: 0 }));
    expect(parsed.type === "connector" && parsed.start).toEqual(end);
  });

  it("weist ungültige Werte ab", () => {
    expect(shapeSchema.safeParse({ ...sticky(), color: "fill" }).success).toBe(false);
    expect(shapeSchema.safeParse({ ...text(), text: "x".repeat(10_001) }).success).toBe(false);
    expect(shapeSchema.safeParse({ ...draw(), points: [] }).success).toBe(false);
    expect(shapeSchema.safeParse({ ...rect(), type: "line" }).success).toBe(false);
    expect(
      shapeSchema.safeParse({ ...rect(), type: "image", assetId: "../etc/passwd" }).success,
    ).toBe(false);
  });
});
