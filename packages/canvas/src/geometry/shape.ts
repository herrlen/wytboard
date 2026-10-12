import type { ConnectorShape, DrawShape, Shape } from "../model/shape.js";
import { isBound } from "../model/shape.js";
import { boxFromPoints, expandBox, unionBoxes, type Box } from "./box.js";
import { dist, distToSegment, rotate, type Vec } from "./vec.js";

/** Schriftgröße der Pfeil-Beschriftung (Welteinheiten). */
export const LABEL_FONT_SIZE = 14;
/** Abtastpunkte einer Kurve für Hit-Test und Umriss. */
const CURVE_SAMPLES = 24;

/** Linie eines Konnektors: Endpunkte und – bei Kurven – zwei Bezier-Kontrollpunkte. */
export interface LinePath {
  a: Vec;
  b: Vec;
  c1: Vec | null;
  c2: Vec | null;
}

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
  } else if (target.type === "diamond" && rx > 0 && ry > 0) {
    t = 1 / (Math.abs(dx) / rx + Math.abs(dy) / ry);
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

/** Austrittsrichtung eines Endes: Seite des festen Ankers bzw. dominante Achse zur Gegenseite. */
function exitDirection(
  end: ConnectorShape["start"],
  target: Shape | undefined,
  from: Vec,
  to: Vec,
): Vec {
  if (
    isBound(end) &&
    target &&
    !end.float &&
    (end.ax === 0 || end.ax === 1 || end.ay === 0 || end.ay === 1)
  ) {
    const local =
      end.ax === 0
        ? { x: -1, y: 0 }
        : end.ax === 1
          ? { x: 1, y: 0 }
          : end.ay === 0
            ? { x: 0, y: -1 }
            : { x: 0, y: 1 };
    return rotate(local, target.rotation);
  }
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return Math.abs(dx) >= Math.abs(dy)
    ? { x: Math.sign(dx) || 1, y: 0 }
    : { x: 0, y: Math.sign(dy) || 1 };
}

/** Kontrollpunkte einer weichen Kurve von a (Richtung da) nach b (Ankunft aus Richtung db). */
export function curveBetween(a: Vec, da: Vec, b: Vec, db: Vec): LinePath {
  const k = Math.max(24, dist(a, b) * 0.45);
  return {
    a,
    b,
    c1: { x: a.x + da.x * k, y: a.y + da.y * k },
    c2: { x: b.x + db.x * k, y: b.y + db.y * k },
  };
}

/** Linienführung eines Konnektors (gerade oder als Kurve). */
export function connectorPath(s: ConnectorShape, lookup: Lookup): LinePath {
  const [a, b] = connectorPoints(s, lookup);
  if (s.route !== "curve") return { a, b, c1: null, c2: null };
  const ta = isBound(s.start) ? lookup(s.start.shapeId) : undefined;
  const tb = isBound(s.end) ? lookup(s.end.shapeId) : undefined;
  return curveBetween(a, exitDirection(s.start, ta, a, b), b, exitDirection(s.end, tb, b, a));
}

/** Punkt auf der Linie bei t (0..1). */
export function pointOnPath(p: LinePath, t: number): Vec {
  if (!p.c1 || !p.c2) return { x: p.a.x + (p.b.x - p.a.x) * t, y: p.a.y + (p.b.y - p.a.y) * t };
  const u = 1 - t;
  const w0 = u * u * u;
  const w1 = 3 * u * u * t;
  const w2 = 3 * u * t * t;
  const w3 = t * t * t;
  return {
    x: w0 * p.a.x + w1 * p.c1.x + w2 * p.c2.x + w3 * p.b.x,
    y: w0 * p.a.y + w1 * p.c1.y + w2 * p.c2.y + w3 * p.b.y,
  };
}

/** Linie als Polylinie (gerade: zwei Punkte). */
export function samplePath(p: LinePath): Vec[] {
  if (!p.c1 || !p.c2) return [p.a, p.b];
  const pts: Vec[] = [];
  for (let i = 0; i <= CURVE_SAMPLES; i++) pts.push(pointOnPath(p, i / CURVE_SAMPLES));
  return pts;
}

/** Punkt, von dem aus die Pfeilspitze am Ende `end` ausgerichtet wird. */
export function headBase(p: LinePath, end: "start" | "end"): Vec {
  if (end === "end") return p.c2 && dist(p.c2, p.b) > 0.01 ? p.c2 : p.a;
  return p.c1 && dist(p.c1, p.a) > 0.01 ? p.c1 : p.b;
}

/** Ungefährer Rahmen der Beschriftung (ohne Textmessung) für Index und Hit-Test. */
export function labelBox(s: ConnectorShape, lookup: Lookup): Box | null {
  if (!s.label) return null;
  const at = pointOnPath(connectorPath(s, lookup), 0.5);
  const lines = s.label.split("\n");
  const longest = Math.max(...lines.map((l) => l.length));
  const hw = (longest * LABEL_FONT_SIZE * 0.6) / 2 + 6;
  const hh = (lines.length * LABEL_FONT_SIZE * 1.3) / 2 + 4;
  return { minX: at.x - hw, minY: at.y - hh, maxX: at.x + hw, maxY: at.y + hh };
}

function distToPolyline(p: Vec, pts: readonly Vec[]): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++)
    best = Math.min(best, distToSegment(p, pts[i - 1]!, pts[i]!));
  return best;
}

export function drawWorldPoints(s: DrawShape): Vec[] {
  return s.points.map(([x, y]) => toWorld(s, { x, y }));
}

/** Umriss für Auswahlrahmen und Einrasten (ohne Strichbreite). */
export function outlinePoints(s: Shape, lookup: Lookup): Vec[] {
  if (s.type === "connector") return samplePath(connectorPath(s, lookup));
  return shapeCorners(s);
}

/** Achsenparalleler Rahmen inklusive Strich – für Index, Culling und Rahmenauswahl. */
export function shapeBounds(s: Shape, lookup: Lookup): Box {
  switch (s.type) {
    case "connector": {
      const p = connectorPath(s, lookup);
      const pts = p.c1 && p.c2 ? [p.a, p.b, p.c1, p.c2] : [p.a, p.b];
      const line = expandBox(boxFromPoints(pts), arrowHeadSize(s.strokeWidth));
      const label = labelBox(s, lookup);
      return label ? unionBoxes([line, label])! : line;
    }
    case "draw":
      return expandBox(boxFromPoints(shapeCorners(s)), s.size / 2);
    case "rect":
    case "ellipse":
    case "diamond":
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
      const label = labelBox(s, lookup);
      if (label && p.x >= label.minX && p.x <= label.maxX && p.y >= label.minY && p.y <= label.maxY)
        return true;
      return (
        distToPolyline(p, samplePath(connectorPath(s, lookup))) <= tolerance + s.strokeWidth / 2
      );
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
    case "ellipse":
    case "diamond": {
      const pad = tolerance + s.strokeWidth / 2;
      const filled = s.fill !== "none" || s.text.length > 0;
      const l = toLocal(s, p);
      if (s.type === "diamond") {
        const rx = s.w / 2;
        const ry = s.h / 2;
        if (rx <= 0 || ry <= 0) return inBox(l, s.w, s.h, pad);
        const d = Math.abs(l.x - rx) / (rx + pad) + Math.abs(l.y - ry) / (ry + pad);
        if (d > 1) return false;
        if (filled) return true;
        const irx = rx - pad;
        const iry = ry - pad;
        if (irx <= 0 || iry <= 0) return true;
        return Math.abs(l.x - rx) / irx + Math.abs(l.y - ry) / iry >= 1;
      }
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
