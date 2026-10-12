import type { Shape } from "../model/shape.js";
import { boxFromPoints, expandBox, type Box } from "./box.js";
import { distToSegment, rotate, type Vec } from "./vec.js";

export function shapeCenter(s: Pick<Shape, "x" | "y" | "w" | "h">): Vec {
  return { x: s.x + s.w / 2, y: s.y + s.h / 2 };
}

/** Lokale Koordinaten (0..w, 0..h) → Welt. */
export function toWorld(s: Shape, p: Vec): Vec {
  return rotate({ x: s.x + p.x, y: s.y + p.y }, s.rotation, shapeCenter(s));
}

/** Welt → lokale Koordinaten der Form. */
export function toLocal(s: Shape, p: Vec): Vec {
  const r = rotate(p, -s.rotation, shapeCenter(s));
  return { x: r.x - s.x, y: r.y - s.y };
}

/** Die vier Ecken des gedrehten Rahmens in Weltkoordinaten (oben links im Uhrzeigersinn). */
export function shapeCorners(s: Shape): [Vec, Vec, Vec, Vec] {
  return [
    toWorld(s, { x: 0, y: 0 }),
    toWorld(s, { x: s.w, y: 0 }),
    toWorld(s, { x: s.w, y: s.h }),
    toWorld(s, { x: 0, y: s.h }),
  ];
}

export function linePoints(s: Shape): [Vec, Vec] {
  const [a, b] = s.points ?? [
    [0, 0],
    [s.w, s.h],
  ];
  return [
    { x: a?.[0] ?? 0, y: a?.[1] ?? 0 },
    { x: b?.[0] ?? s.w, y: b?.[1] ?? s.h },
  ];
}

export function lineWorldPoints(s: Shape): [Vec, Vec] {
  const [a, b] = linePoints(s);
  return [toWorld(s, a), toWorld(s, b)];
}

/** Achsenparalleler Rahmen inklusive halber Strichbreite – für Index, Culling und Rahmenauswahl. */
export function shapeBounds(s: Shape): Box {
  const pts = s.type === "line" ? lineWorldPoints(s) : shapeCorners(s);
  return expandBox(boxFromPoints(pts), s.strokeWidth / 2);
}

/**
 * Trifft der Weltpunkt `p` die Form? `tolerance` in Welteinheiten (Klicktoleranz / Zoom).
 * Gefüllte Formen treffen auf der Fläche, ungefüllte nur am Rand.
 */
export function hitTestShape(s: Shape, p: Vec, tolerance: number): boolean {
  const pad = tolerance + s.strokeWidth / 2;
  if (s.type === "line") {
    const [a, b] = lineWorldPoints(s);
    return distToSegment(p, a, b) <= pad;
  }
  const l = toLocal(s, p);
  if (s.type === "rect") {
    const inOuter = l.x >= -pad && l.x <= s.w + pad && l.y >= -pad && l.y <= s.h + pad;
    if (!inOuter) return false;
    if (s.fill !== "none") return true;
    const inInner = l.x > pad && l.x < s.w - pad && l.y > pad && l.y < s.h - pad;
    return !inInner;
  }
  // Ellipse: normierter Abstand vom Mittelpunkt, Toleranz über die Halbachsen
  const rx = s.w / 2;
  const ry = s.h / 2;
  const dx = l.x - rx;
  const dy = l.y - ry;
  const outer = (dx * dx) / (rx + pad) ** 2 + (dy * dy) / (ry + pad) ** 2;
  if (outer > 1) return false;
  if (s.fill !== "none") return true;
  const irx = rx - pad;
  const iry = ry - pad;
  if (irx <= 0 || iry <= 0) return true;
  return (dx * dx) / irx ** 2 + (dy * dy) / iry ** 2 >= 1;
}
