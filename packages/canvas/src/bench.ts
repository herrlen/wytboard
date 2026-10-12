import type { NewShape } from "./model/shape.js";
import { DEFAULT_FONT_SIZE, DEFAULT_STROKE_WIDTH, STICKY_COLORS } from "./model/shape.js";

/**
 * Formen für die Messlatte (ADR-001): n gemischte Formen in einem Raster, teils gedreht –
 * Rechtecke, Ellipsen, Stickies mit Text und Linien.
 * Nur für Benchmark und Tests – nicht für Nutzerinhalte.
 */
export function createBenchShapes(n: number, spacing = 140): NewShape[] {
  const cols = Math.ceil(Math.sqrt(n));
  const shapes: NewShape[] = [];
  for (let i = 0; i < n; i++) {
    const x = (i % cols) * spacing;
    const y = Math.floor(i / cols) * spacing;
    const rotation = i % 5 === 0 ? Math.PI / 12 : 0;
    const color = STICKY_COLORS[i % STICKY_COLORS.length] ?? "yellow";
    switch (i % 4) {
      case 0:
      case 1:
        shapes.push({
          type: i % 4 === 0 ? "rect" : "ellipse",
          x,
          y,
          w: 100,
          h: 80,
          rotation,
          fill: color,
          stroke: "stroke",
          strokeWidth: DEFAULT_STROKE_WIDTH,
          text: "",
          fontSize: DEFAULT_FONT_SIZE,
        });
        break;
      case 2:
        shapes.push({ type: "sticky", x, y, w: 100, h: 100, rotation, color, text: `Idee ${i}` });
        break;
      default:
        shapes.push({
          type: "connector",
          x: 0,
          y: 0,
          w: 0,
          h: 0,
          rotation: 0,
          start: { x, y },
          end: { x: x + 100, y: y + 60 },
          stroke: "stroke",
          strokeWidth: DEFAULT_STROKE_WIDTH,
          startHead: "none",
          endHead: "arrow",
        });
    }
  }
  return shapes;
}
