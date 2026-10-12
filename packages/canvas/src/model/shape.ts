import { TECH_LIMITS } from "@wytboard/shared";
import { z } from "zod";
import { isValidIndexKey } from "./index-key.js";

export const SHAPE_TYPES = [
  "rect",
  "ellipse",
  "sticky",
  "text",
  "connector",
  "draw",
  "frame",
  "image",
] as const;
export type ShapeType = (typeof SHAPE_TYPES)[number];

/**
 * Farben sind Schlüssel, keine Farbwerte: Das Theme der Web-App löst sie über Design-Tokens auf
 * (CLAUDE.md, Regel 3). „fill“ und „stroke“ sind die Standardfarben für Formen und Text.
 */
export const STICKY_COLORS = ["yellow", "orange", "pink", "violet", "blue", "green"] as const;
export type StickyColor = (typeof STICKY_COLORS)[number];
export const PALETTE_COLORS = ["fill", "stroke", ...STICKY_COLORS] as const;
export type PaletteColor = (typeof PALETTE_COLORS)[number];
export type FillColor = PaletteColor | "none";

export const ARROW_HEADS = ["none", "arrow"] as const;
export type ArrowHead = (typeof ARROW_HEADS)[number];

const coord = z.number().finite().min(-1e7).max(1e7);
const size = z.number().finite().min(0).max(1e6);
const text = z.string().max(TECH_LIMITS.textMaxLength);
const fontSize = z.number().finite().min(1).max(1000);
const palette = z.enum(PALETTE_COLORS);

/**
 * Gemeinsame Felder. (x, y, w, h) ist der Rahmen ohne Drehung; gedreht wird um dessen Mitte.
 * `parentId` zeigt auf den Frame, in dem die Form liegt.
 */
const base = {
  id: z.string().min(1).max(64),
  x: coord,
  y: coord,
  w: size,
  h: size,
  rotation: z.number().finite(),
  index: z.string().max(256).refine(isValidIndexKey),
  parentId: z.string().min(1).max(64).optional(),
};

/** Ende eines Konnektors: freier Weltpunkt oder an einer Form angedockt. */
export const connectorEndSchema = z.union([
  // Angedockt zuerst: Zod entfernt unbekannte Felder, ein freier Punkt würde shapeId verschlucken.
  z.object({
    shapeId: z.string().min(1).max(64),
    /** Anker im Rahmen der Zielform (0..1); `float` = am Rand Richtung Gegenseite */
    ax: z.number().min(0).max(1),
    ay: z.number().min(0).max(1),
    float: z.boolean(),
    /** Letzte bekannte Position, falls die Zielform fehlt */
    x: coord,
    y: coord,
  }),
  z.object({ x: coord, y: coord }),
]);
export type ConnectorEnd = z.infer<typeof connectorEndSchema>;
export type BoundEnd = Extract<ConnectorEnd, { shapeId: string }>;
export const isBound = (end: ConnectorEnd): end is BoundEnd => "shapeId" in end;

/** Punkt eines Freihand-Strichs: x, y relativ zum Rahmen, Druck 0..1. */
const drawPoint = z.tuple([coord, coord, z.number().min(0).max(1)]);
export type DrawPoint = z.infer<typeof drawPoint>;

const geometric = {
  ...base,
  fill: z.enum([...PALETTE_COLORS, "none"]),
  stroke: palette,
  strokeWidth: z.number().finite().min(0).max(64),
  text,
  fontSize,
};

export const shapeSchema = z.discriminatedUnion("type", [
  z.object({ ...geometric, type: z.literal("rect") }),
  z.object({ ...geometric, type: z.literal("ellipse") }),
  z.object({
    ...base,
    type: z.literal("sticky"),
    color: z.enum(STICKY_COLORS),
    text,
    /** Wer das Sticky angelegt hat – nur die ID, den Namen löst die Web-App auf (DSGVO) */
    authorId: z.string().min(1).max(64).optional(),
    /** Autor klein unten im Sticky anzeigen */
    showAuthor: z.boolean().optional(),
  }),
  z.object({
    ...base,
    type: z.literal("text"),
    text,
    fontSize,
    color: palette,
    /** Breite folgt dem Inhalt, bis sie von Hand gezogen wird */
    autoWidth: z.boolean(),
  }),
  z.object({
    ...base,
    type: z.literal("connector"),
    start: connectorEndSchema,
    end: connectorEndSchema,
    stroke: palette,
    strokeWidth: z.number().finite().min(0.5).max(64),
    startHead: z.enum(ARROW_HEADS),
    endHead: z.enum(ARROW_HEADS),
  }),
  z.object({
    ...base,
    type: z.literal("draw"),
    points: z.array(drawPoint).min(1).max(TECH_LIMITS.drawMaxPoints),
    color: palette,
    size: z.number().finite().min(1).max(64),
    /** Echter Stiftdruck (sonst simuliert aus der Geschwindigkeit) */
    pen: z.boolean(),
  }),
  z.object({
    ...base,
    type: z.literal("frame"),
    name: z.string().max(TECH_LIMITS.frameNameMaxLength),
  }),
  z.object({ ...base, type: z.literal("image"), assetId: z.uuid() }),
]);

export type Shape = z.infer<typeof shapeSchema>;
export type ShapeOf<T extends ShapeType> = Extract<Shape, { type: T }>;
export type RectShape = ShapeOf<"rect">;
export type EllipseShape = ShapeOf<"ellipse">;
export type StickyShape = ShapeOf<"sticky">;
export type TextShape = ShapeOf<"text">;
export type ConnectorShape = ShapeOf<"connector">;
export type DrawShape = ShapeOf<"draw">;
export type FrameShape = ShapeOf<"frame">;
export type ImageShape = ShapeOf<"image">;

/** Neue Form ohne ID und Ebenen-Schlüssel (vergibt das Board). */
export type NewShape = Shape extends infer S
  ? S extends Shape
    ? Omit<S, "id" | "index">
    : never
  : never;

/**
 * Teiländerung an einer Form. Bewusst locker typisiert (alle Felder aller Typen): lokale
 * Änderungen kommen nur aus der Engine; fremde Daten prüft der Store mit Zod.
 * `null` entfernt ein optionales Feld (z. B. parentId).
 */
export interface ShapePatch {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  rotation?: number;
  index?: string;
  parentId?: string | null;
  fill?: FillColor;
  stroke?: PaletteColor;
  strokeWidth?: number;
  text?: string;
  fontSize?: number;
  color?: PaletteColor;
  autoWidth?: boolean;
  start?: ConnectorEnd;
  end?: ConnectorEnd;
  startHead?: ArrowHead;
  endHead?: ArrowHead;
  points?: DrawPoint[];
  size?: number;
  pen?: boolean;
  name?: string;
  assetId?: string;
  authorId?: string | null;
  showAuthor?: boolean;
}

export const DEFAULT_STROKE_WIDTH = 2;
export const DEFAULT_FONT_SIZE = 16;
export const TEXT_FONT_SIZE = 24;
export const STICKY_SIZE = 200;

/** Formen, in die man schreiben kann (Doppelklick). */
export function hasText(s: Shape): s is RectShape | EllipseShape | StickyShape | TextShape {
  return s.type === "rect" || s.type === "ellipse" || s.type === "sticky" || s.type === "text";
}

export function newShapeId(): string {
  return crypto.randomUUID();
}
