import type { ConnectorShape, DrawShape, Shape } from "../model/shape.js";
import { isBound } from "../model/shape.js";
import { boxFromPoints, expandBox, type Box } from "./box.js";
import { dist, distToSegment, rotate, type Vec } from "./vec.js";

/** Zugriff auf andere Formen – Konnektoren brauchen ihre Zielformen. */
export type Lookup = (id: string) => Shape | undefined;

/** Größe der Pfeilspitze in Welteinheiten. */
export function arrowHeadSize(strokeWidth: number): number {
  return 8 + strokeWidth * 2;
}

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

/** Randpunkt der Form auf dem Strahl von ihrer Mitte Richtung `from` (Mitte, wenn `from` innen liegt). */
export function clipToOutline(target: Shape, from: Vec): Vec {
  const l = toLocal(target, from);
  const rx = target.w / 2;
  const ry = target.h / 2;
  const dx = l.x - rx;
  const dy = l.y - ry;
  if (dx === 0 && dy === 0) return shapeCenter(target);
  let t: number;
  if (target.type === "ellipse" && rx > 0 && ry > 0) {
    t = 1 / Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2);
  } else {
    t = Math.min(dx !== 0 ? rx / Math.abs(dx) : Infinity, dy !== 0 ? ry / Math.abs(dy) : Infinity);
  }
  if (t >= 1) return shapeCenter(target);
  return toWorld(target, { x: rx + dx * t, y: ry + dy * t });
}

/** Weltposition eines festen Ankers (0..1 im Rahmen der Form). */
export function anchorPoint(target: Shape, ax: number, ay: number): Vec {
  return toWorld(target, { x: ax * target.w, y: ay * target.h });
}

/**
 * Endpunkte eines Konnektors in Weltkoordinaten. Angedockte Enden folgen ihrer Zielform;
 * „schwebende“ Enden sitzen am Rand der Form, Richtung Gegenseite.
 */
export function connectorPoints(s: ConnectorShape, lookup: Lookup): [Vec, Vec] {
  const ta = isBound(s.start) ? lookup(s.start.shapeId) : undefined;
  const tb = isBound(s.end) ? lookup(s.end.shapeId) : undefined;
  const rough = (end: ConnectorShape["start"], target: Shape | undefined): Vec => {
    if (!isBound(end) || !target) return { x: end.x, y: end.y };
    return end.float ? shapeCenter(target) : anchorPoint(target, end.ax, end.ay);
  };
  const ra = rough(s.start, ta);
  const rb = rough(s.end, tb);
  const a = ta && isBound(s.start) && s.start.float ? clipToOutline(ta, rb) : ra;
  const b = tb && isBound(s.end) && s.end.float ? clipToOutline(tb, a) : rb;
  return [a, b];
}

export function drawWorldPoints(s: DrawShape): Vec[] {
  return s.points.map(([x, y]) => toWorld(s, { x, y }));
}

/** Umriss für Auswahlrahmen und Einrasten (ohne Strichbreite). */
export function outlinePoints(s: Shape, lookup: Lookup): Vec[] {
  if (s.type === "connector") return connectorPoints(s, lookup);
  return shapeCorners(s);
}

/** Achsenparalleler Rahmen inklusive Strich – für Index, Culling und Rahmenauswahl. */
export function shapeBounds(s: Shape, lookup: Lookup): Box {
  switch (s.type) {
    case "connector":
      return expandBox(boxFromPoints(connectorPoints(s, lookup)), arrowHeadSize(s.strokeWidth));
    case "draw":
      return expandBox(boxFromPoints(shapeCorners(s)), s.size / 2);
    case "rect":
    case "ellipse":
      return expandBox(boxFromPoints(shapeCorners(s)), s.strokeWidth / 2);
    default:
      return boxFromPoints(shapeCorners(s));
  }
}

function inBox(l: Vec, w: number, h: number, pad: number): boolean {
  return l.x >= -pad && l.x <= w + pad && l.y >= -pad && l.y <= h + pad;
}

/**
 * Trifft der Weltpunkt `p` die Form? `tolerance` in Welteinheiten (Klicktoleranz / Zoom).
 * Gefüllte Formen treffen auf der Fläche, ungefüllte nur am Rand. Frames treffen nur am Rand –
 * ihr Titel wird im Store gesondert geprüft, damit man im Frame frei aufziehen kann.
 */
export function hitTestShape(s: Shape, p: Vec, tolerance: number, lookup: Lookup): boolean {
  switch (s.type) {
    case "connector": {
      const [a, b] = connectorPoints(s, lookup);
      return distToSegment(p, a, b) <= tolerance + s.strokeWidth / 2;
    }
    case "draw": {
      const l = toLocal(s, p);
      const pad = tolerance + s.size / 2;
      if (!inBox(l, s.w, s.h, pad)) return false;
      const pts = s.points;
      if (pts.length === 1) return dist(l, { x: pts[0]![0], y: pts[0]![1] }) <= pad;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1]!;
        const b = pts[i]!;
        if (distToSegment(l, { x: a[0], y: a[1] }, { x: b[0], y: b[1] }) <= pad) return true;
      }
      return false;
    }
    case "frame": {
      const l = toLocal(s, p);
      if (!inBox(l, s.w, s.h, tolerance)) return false;
      return !(
        l.x > tolerance &&
        l.x < s.w - tolerance &&
        l.y > tolerance &&
        l.y < s.h - tolerance
      );
    }
    case "sticky":
    case "text":
    case "image":
      return inBox(toLocal(s, p), s.w, s.h, tolerance);
    case "rect":
    case "ellipse": {
      const pad = tolerance + s.strokeWidth / 2;
      const filled = s.fill !== "none" || s.text.length > 0;
      const l = toLocal(s, p);
      if (s.type === "rect") {
        if (!inBox(l, s.w, s.h, pad)) return false;
        if (filled) return true;
        return !(l.x > pad && l.x < s.w - pad && l.y > pad && l.y < s.h - pad);
      }
      const rx = s.w / 2;
      const ry = s.h / 2;
      const dx = l.x - rx;
      const dy = l.y - ry;
      if ((dx * dx) / (rx + pad) ** 2 + (dy * dy) / (ry + pad) ** 2 > 1) return false;
      if (filled) return true;
      const irx = rx - pad;
      const iry = ry - pad;
      if (irx <= 0 || iry <= 0) return true;
      return (dx * dx) / irx ** 2 + (dy * dy) / iry ** 2 >= 1;
    }
  }
}
