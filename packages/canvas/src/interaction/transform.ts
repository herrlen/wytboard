import { boxFromPoints, unionBoxes, type Box } from "../geometry/box.js";
import { outlinePoints, shapeCenter, type Lookup } from "../geometry/shape.js";
import { normalizeAngle, rotate, snapAngle, type Vec } from "../geometry/vec.js";
import { isBound, type ConnectorEnd, type Shape, type ShapePatch } from "../model/shape.js";

export const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
export type Handle = (typeof HANDLES)[number];

/** Auswahlrahmen: bei einer Form deren gedrehter Rahmen, bei mehreren das umschließende Rechteck. */
export interface Frame {
  center: Vec;
  w: number;
  h: number;
  rotation: number;
}

export const ROTATION_SNAP = Math.PI / 12; // 15°

/** Umschließendes Rechteck der Umrisse (ohne Strichbreite) – für Rahmen und Einrasten. */
export function outlineBox(shapes: readonly Shape[], lookup: Lookup): Box | null {
  return unionBoxes(shapes.map((s) => boxFromPoints(outlinePoints(s, lookup))));
}

export function frameOf(shapes: readonly Shape[], lookup: Lookup): Frame | null {
  const first = shapes[0];
  if (!first) return null;
  if (shapes.length === 1 && first.type !== "connector") {
    return { center: shapeCenter(first), w: first.w, h: first.h, rotation: first.rotation };
  }
  const box = outlineBox(shapes, lookup);
  if (!box) return null;
  return {
    center: { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 },
    w: box.maxX - box.minX,
    h: box.maxY - box.minY,
    rotation: 0,
  };
}

/** Position eines Griffs relativ zur Rahmenmitte, ungedreht. */
function handleOffset(handle: Handle, w: number, h: number): Vec {
  const x = handle.includes("w") ? -w / 2 : handle.includes("e") ? w / 2 : 0;
  const y = handle.includes("n") ? -h / 2 : handle.includes("s") ? h / 2 : 0;
  return { x, y };
}

export function handlePosition(frame: Frame, handle: Handle): Vec {
  const o = handleOffset(handle, frame.w, frame.h);
  return rotate({ x: frame.center.x + o.x, y: frame.center.y + o.y }, frame.rotation, frame.center);
}

/** Drehgriff über der oberen Kante; `offset` in Welteinheiten. */
export function rotateHandlePosition(frame: Frame, offset: number): Vec {
  return rotate(
    { x: frame.center.x, y: frame.center.y - frame.h / 2 - offset },
    frame.rotation,
    frame.center,
  );
}

/** Freie Konnektor-Enden durch `map` schicken; angedockte bleiben an ihrer Form. */
function mapEnd(end: ConnectorEnd, map: (p: Vec) => Vec): ConnectorEnd {
  if (isBound(end)) return end;
  const p = map(end);
  return { x: p.x, y: p.y };
}

/** Verschiebt eine Form; bei Konnektoren nur die freien Enden. */
export function translatePatch(s: Shape, dx: number, dy: number): ShapePatch {
  if (s.type === "connector") {
    const move = (p: Vec) => ({ x: p.x + dx, y: p.y + dy });
    return { start: mapEnd(s.start, move), end: mapEnd(s.end, move) };
  }
  return { x: s.x + dx, y: s.y + dy };
}

/**
 * Neuer Rahmen im lokalen Koordinatensystem des Startrahmens (0..w, 0..h), wenn `handle`
 * nach `local` gezogen wird. Ergebnis kann gespiegelt sein (x1 < x0 bzw. y1 < y0).
 */
export function resizeLocal(
  w: number,
  h: number,
  handle: Handle,
  local: Vec,
  keepAspect: boolean,
): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = 0;
  let y0 = 0;
  let x1 = w;
  let y1 = h;
  if (handle.includes("w")) x0 = local.x;
  if (handle.includes("e")) x1 = local.x;
  if (handle.includes("n")) y0 = local.y;
  if (handle.includes("s")) y1 = local.y;

  if (keepAspect && w > 0 && h > 0) {
    const ratio = w / h;
    const horizontal = handle.includes("w") || handle.includes("e");
    const vertical = handle.includes("n") || handle.includes("s");
    let dx = x1 - x0;
    let dy = y1 - y0;
    if (horizontal && vertical) {
      if (Math.abs(dx) / w > Math.abs(dy) / h) dy = (Math.sign(dy) || 1) * (Math.abs(dx) / ratio);
      else dx = (Math.sign(dx) || 1) * Math.abs(dy) * ratio;
      if (handle.includes("w")) x0 = x1 - dx;
      else x1 = x0 + dx;
      if (handle.includes("n")) y0 = y1 - dy;
      else y1 = y0 + dy;
    } else if (vertical) {
      dx = Math.abs(dy) * ratio;
      x0 = (w - dx) / 2;
      x1 = x0 + dx;
    } else {
      dy = Math.abs(dx) / ratio;
      y0 = (h - dy) / 2;
      y1 = y0 + dy;
    }
  }
  return { x0, y0, x1, y1 };
}

/** Freihand-Punkte mitskalieren (und spiegeln). */
function scaleDrawPoints(s: Shape, sx: number, sy: number, newW: number, newH: number) {
  if (s.type !== "draw") return undefined;
  return s.points.map(([px, py, p]): [number, number, number] => {
    const x = px * Math.abs(sx);
    const y = py * Math.abs(sy);
    return [sx < 0 ? newW - x : x, sy < 0 ? newH - y : y, p];
  });
}

/** Skaliert eine einzelne (ggf. gedrehte) Form über einen Griff. Nicht für Konnektoren. */
export function resizeSingle(
  start: Shape,
  handle: Handle,
  pointer: Vec,
  keepAspect: boolean,
): ShapePatch {
  const c = shapeCenter(start);
  const r = rotate(pointer, -start.rotation, c);
  const local = { x: r.x - start.x, y: r.y - start.y };
  const { x0, y0, x1, y1 } = resizeLocal(start.w, start.h, handle, local, keepAspect);
  const newW = Math.abs(x1 - x0);
  const newH = Math.abs(y1 - y0);
  const centerLocal = { x: start.x + (x0 + x1) / 2, y: start.y + (y0 + y1) / 2 };
  const center = rotate(centerLocal, start.rotation, c);
  const sx = start.w > 0 ? (x1 - x0) / start.w : x1 < x0 ? -1 : 1;
  const sy = start.h > 0 ? (y1 - y0) / start.h : y1 < y0 ? -1 : 1;
  const patch: ShapePatch = {
    x: center.x - newW / 2,
    y: center.y - newH / 2,
    w: newW,
    h: newH,
  };
  const points = scaleDrawPoints(start, sx, sy, newW, newH);
  if (points) patch.points = points;
  return patch;
}

/** Skaliert mehrere Formen über den gemeinsamen, achsenparallelen Rahmen. */
export function resizeGroup(
  starts: readonly Shape[],
  frame: Frame,
  handle: Handle,
  pointer: Vec,
  keepAspect: boolean,
): Map<string, ShapePatch> {
  const minX = frame.center.x - frame.w / 2;
  const minY = frame.center.y - frame.h / 2;
  const local = { x: pointer.x - minX, y: pointer.y - minY };
  const { x0, y0, x1, y1 } = resizeLocal(frame.w, frame.h, handle, local, keepAspect);
  const sx = frame.w > 0 ? (x1 - x0) / frame.w : 1;
  const sy = frame.h > 0 ? (y1 - y0) / frame.h : 1;
  const map = (p: Vec): Vec => ({
    x: minX + x0 + (p.x - minX) * sx,
    y: minY + y0 + (p.y - minY) * sy,
  });
  const mirrored = sx < 0 !== sy < 0;
  const patches = new Map<string, ShapePatch>();
  for (const s of starts) {
    if (s.type === "connector") {
      patches.set(s.id, { start: mapEnd(s.start, map), end: mapEnd(s.end, map) });
      continue;
    }
    const c = map(shapeCenter(s));
    const w = s.w * Math.abs(sx);
    const h = s.h * Math.abs(sy);
    const patch: ShapePatch = { x: c.x - w / 2, y: c.y - h / 2, w, h };
    if (mirrored && s.rotation !== 0) patch.rotation = normalizeAngle(-s.rotation);
    const points = scaleDrawPoints(s, sx, sy, w, h);
    if (points) patch.points = points;
    patches.set(s.id, patch);
  }
  return patches;
}

/** Dreht Formen um `center`; Shift rastet in 15°-Schritten ein. */
export function rotateShapes(
  starts: readonly Shape[],
  center: Vec,
  startAngle: number,
  pointer: Vec,
  snap: boolean,
): Map<string, ShapePatch> {
  let delta = Math.atan2(pointer.y - center.y, pointer.x - center.x) - startAngle;
  const single = starts.length === 1 ? starts[0] : undefined;
  if (snap) {
    delta = single
      ? snapAngle(single.rotation + delta, ROTATION_SNAP) - single.rotation
      : snapAngle(delta, ROTATION_SNAP);
  }
  const patches = new Map<string, ShapePatch>();
  const turn = (p: Vec) => rotate(p, delta, center);
  for (const s of starts) {
    if (s.type === "connector") {
      patches.set(s.id, { start: mapEnd(s.start, turn), end: mapEnd(s.end, turn) });
      continue;
    }
    const c = turn(shapeCenter(s));
    patches.set(s.id, {
      x: c.x - s.w / 2,
      y: c.y - s.h / 2,
      rotation: normalizeAngle(s.rotation + delta),
    });
  }
  return patches;
}
