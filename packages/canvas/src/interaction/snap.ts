import type { Box } from "../geometry/box.js";

/** Hilfslinie beim Einrasten, in Weltkoordinaten. */
export interface Guide {
  axis: "x" | "y";
  /** Position auf der Achse (x bei vertikaler, y bei horizontaler Linie) */
  pos: number;
  from: number;
  to: number;
}

export interface SnapResult {
  dx: number;
  dy: number;
  guides: Guide[];
}

const xs = (b: Box): [number, number, number] => [b.minX, (b.minX + b.maxX) / 2, b.maxX];
const ys = (b: Box): [number, number, number] => [b.minY, (b.minY + b.maxY) / 2, b.maxY];

function bestOffset(moving: readonly number[], targets: readonly number[], threshold: number) {
  let best: number | null = null;
  for (const m of moving) {
    for (const t of targets) {
      const d = t - m;
      if (Math.abs(d) <= threshold && (best === null || Math.abs(d) < Math.abs(best))) best = d;
    }
  }
  return best;
}

/**
 * Rastet den Rahmen `moving` an Kanten und Mitten der `candidates` ein.
 * `threshold` in Welteinheiten; `grid` > 0 rastet ohne Objekttreffer am Raster ein.
 */
export function snapBox(
  moving: Box,
  candidates: readonly Box[],
  threshold: number,
  grid = 0,
): SnapResult {
  const tx = candidates.flatMap(xs);
  const ty = candidates.flatMap(ys);
  let dx = bestOffset(xs(moving), tx, threshold);
  let dy = bestOffset(ys(moving), ty, threshold);
  if (grid > 0) {
    dx ??= Math.round(moving.minX / grid) * grid - moving.minX;
    dy ??= Math.round(moving.minY / grid) * grid - moving.minY;
  }
  const result: SnapResult = { dx: dx ?? 0, dy: dy ?? 0, guides: [] };
  const snapped: Box = {
    minX: moving.minX + result.dx,
    maxX: moving.maxX + result.dx,
    minY: moving.minY + result.dy,
    maxY: moving.maxY + result.dy,
  };
  const eps = 1e-6;
  if (dx !== null) {
    for (const x of xs(snapped)) {
      const hits = candidates.filter((c) => xs(c).some((cx) => Math.abs(cx - x) < eps));
      if (hits.length === 0) continue;
      result.guides.push({
        axis: "x",
        pos: x,
        from: Math.min(snapped.minY, ...hits.map((c) => c.minY)),
        to: Math.max(snapped.maxY, ...hits.map((c) => c.maxY)),
      });
    }
  }
  if (dy !== null) {
    for (const y of ys(snapped)) {
      const hits = candidates.filter((c) => ys(c).some((cy) => Math.abs(cy - y) < eps));
      if (hits.length === 0) continue;
      result.guides.push({
        axis: "y",
        pos: y,
        from: Math.min(snapped.minX, ...hits.map((c) => c.minX)),
        to: Math.max(snapped.maxX, ...hits.map((c) => c.maxX)),
      });
    }
  }
  return result;
}
