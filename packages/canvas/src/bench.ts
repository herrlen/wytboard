import type { Shape } from "./model/shape.js";
import { defaultStyle, SHAPE_TYPES } from "./model/shape.js";

const BENCH_COLORS = ["fill", "yellow", "orange", "pink", "violet", "blue", "green"] as const;

/**
 * Formen für die Messlatte (ADR-001): n gemischte Formen in einem Raster, teils gedreht.
 * Nur für Benchmark und Tests – nicht für Nutzerinhalte.
 */
export function createBenchShapes(n: number, spacing = 140): Omit<Shape, "id" | "index">[] {
  const cols = Math.ceil(Math.sqrt(n));
  const shapes: Omit<Shape, "id" | "index">[] = [];
  for (let i = 0; i < n; i++) {
    const type = SHAPE_TYPES[i % SHAPE_TYPES.length] ?? "rect";
    const x = (i % cols) * spacing;
    const y = Math.floor(i / cols) * spacing;
    const style = defaultStyle(type);
    shapes.push({
      type,
      x,
      y,
      w: 100,
      h: type === "line" ? 60 : 80,
      rotation: i % 5 === 0 ? Math.PI / 12 : 0,
      ...style,
      fill: type === "line" ? "none" : (BENCH_COLORS[i % BENCH_COLORS.length] ?? "fill"),
      ...(type === "line"
        ? {
            points: [
              [0, 0],
              [100, 60],
            ] as [number, number][],
          }
        : {}),
    });
  }
  return shapes;
}
