import { describe, expect, it } from "vitest";
import {
  MAX_ZOOM,
  MIN_ZOOM,
  fitBox,
  panBy,
  screenToWorld,
  viewportBox,
  worldToScreen,
  zoomAt,
} from "./camera.js";

describe("Kamera", () => {
  const cam = { x: 100, y: 50, z: 2 };

  it("rechnet Bildschirm ↔ Welt hin und zurück", () => {
    const p = { x: 37, y: 91 };
    const back = worldToScreen(cam, screenToWorld(cam, p));
    expect(back.x).toBeCloseTo(p.x);
    expect(back.y).toBeCloseTo(p.y);
    expect(screenToWorld(cam, { x: 0, y: 0 })).toEqual({ x: 100, y: 50 });
  });

  it("zoomt um den Zeiger: der Weltpunkt darunter bleibt stehen", () => {
    const screen = { x: 300, y: 200 };
    const before = screenToWorld(cam, screen);
    const next = zoomAt(cam, screen, 3.5);
    const after = screenToWorld(next, screen);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
    expect(next.z).toBe(3.5);
  });

  it("begrenzt den Zoom", () => {
    expect(zoomAt(cam, { x: 0, y: 0 }, 100).z).toBe(MAX_ZOOM);
    expect(zoomAt(cam, { x: 0, y: 0 }, 0.0001).z).toBe(MIN_ZOOM);
  });

  it("verschiebt in Bildschirmpixeln", () => {
    expect(panBy(cam, { x: 20, y: -10 })).toEqual({ x: 90, y: 55, z: 2 });
  });

  it("liefert den sichtbaren Ausschnitt und passt Rahmen ein", () => {
    expect(viewportBox(cam, 800, 600)).toEqual({ minX: 100, minY: 50, maxX: 500, maxY: 350 });
    const fit = fitBox({ minX: 0, minY: 0, maxX: 1000, maxY: 500 }, 800, 600, 0);
    expect(fit.z).toBeCloseTo(0.8);
    const vp = viewportBox(fit, 800, 600);
    expect((vp.minX + vp.maxX) / 2).toBeCloseTo(500);
    expect((vp.minY + vp.maxY) / 2).toBeCloseTo(250);
  });
});
