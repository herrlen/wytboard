import { z } from "zod";
import { isValidIndexKey } from "./index-key.js";

export const SHAPE_TYPES = ["rect", "ellipse", "line"] as const;
export type ShapeType = (typeof SHAPE_TYPES)[number];

/**
 * Farben sind Schlüssel, keine Farbwerte: Das Theme der Web-App löst sie über Design-Tokens auf
 * (CLAUDE.md, Regel 3). „fill“ und „stroke“ sind die Standardfarben für Formen.
 */
export const PALETTE_COLORS = [
  "fill",
  "stroke",
  "yellow",
  "orange",
  "pink",
  "violet",
  "blue",
  "green",
] as const;
export type PaletteColor = (typeof PALETTE_COLORS)[number];
export type FillColor = PaletteColor | "none";

const coord = z.number().finite().min(-1e7).max(1e7);
const size = z.number().finite().min(0).max(1e6);

/**
 * Eine Form als flacher Record – so liegt sie auch im Yjs-Dokument (eine Y.Map je Form).
 * (x, y, w, h) ist der Rahmen ohne Drehung; gedreht wird um dessen Mitte.
 * Linien speichern ihre Endpunkte relativ zur linken oberen Ecke des Rahmens.
 */
export const shapeSchema = z.object({
  id: z.string().min(1).max(64),
  type: z.enum(SHAPE_TYPES),
  x: coord,
  y: coord,
  w: size,
  h: size,
  rotation: z.number().finite(),
  index: z.string().max(256).refine(isValidIndexKey),
  fill: z.enum([...PALETTE_COLORS, "none"]),
  stroke: z.enum(PALETTE_COLORS),
  strokeWidth: z.number().finite().min(0).max(64),
  points: z
    .array(z.tuple([coord, coord]))
    .max(2)
    .optional(),
});

export type Shape = z.infer<typeof shapeSchema>;
export type ShapeProps = Omit<Shape, "id" | "type" | "index">;

export const DEFAULT_STROKE_WIDTH = 2;

/** Standardwerte je Formtyp. */
export function defaultStyle(type: ShapeType): Pick<Shape, "fill" | "stroke" | "strokeWidth"> {
  return {
    fill: type === "line" ? "none" : "fill",
    stroke: "stroke",
    strokeWidth: DEFAULT_STROKE_WIDTH,
  };
}

export function newShapeId(): string {
  return crypto.randomUUID();
}
