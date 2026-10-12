import type { Box } from "./geometry/box.js";
import type { Vec } from "./geometry/vec.js";

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 8;

/**
 * Kamera: (x, y) ist der Weltpunkt in der linken oberen Ecke des Viewports, z der Zoom.
 * Bildschirm = (Welt − Kamera) · z
 */
export interface Camera {
  x: number;
  y: number;
  z: number;
}

export const clampZoom = (z: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

export function screenToWorld(c: Camera, p: Vec): Vec {
  return { x: p.x / c.z + c.x, y: p.y / c.z + c.y };
}

export function worldToScreen(c: Camera, p: Vec): Vec {
  return { x: (p.x - c.x) * c.z, y: (p.y - c.y) * c.z };
}

/** Verschiebt um eine Strecke in Bildschirmpixeln. */
export function panBy(c: Camera, delta: Vec): Camera {
  return { x: c.x - delta.x / c.z, y: c.y - delta.y / c.z, z: c.z };
}

/** Zoomt so, dass der Weltpunkt unter `screenPoint` dort liegen bleibt. */
export function zoomAt(c: Camera, screenPoint: Vec, nextZoom: number): Camera {
  const z = clampZoom(nextZoom);
  const world = screenToWorld(c, screenPoint);
  return { x: world.x - screenPoint.x / z, y: world.y - screenPoint.y / z, z };
}

/** Sichtbarer Weltausschnitt für einen Viewport der Größe width × height (CSS-Pixel). */
export function viewportBox(c: Camera, width: number, height: number): Box {
  return { minX: c.x, minY: c.y, maxX: c.x + width / c.z, maxY: c.y + height / c.z };
}

/** Kamera, die `box` mit Rand `padding` (Bildschirmpixel) in den Viewport einpasst. */
export function fitBox(box: Box, width: number, height: number, padding = 64): Camera {
  const bw = Math.max(1, box.maxX - box.minX);
  const bh = Math.max(1, box.maxY - box.minY);
  const z = clampZoom(Math.min((width - padding * 2) / bw, (height - padding * 2) / bh, 1));
  return {
    x: (box.minX + box.maxX) / 2 - width / 2 / z,
    y: (box.minY + box.maxY) / 2 - height / 2 / z,
    z,
  };
}
