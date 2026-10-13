import { TECH_LIMITS } from "@wytboard/shared";
import type { Camera } from "../camera.js";
import { unionBoxes, type Box } from "../geometry/box.js";
import { shapeBounds } from "../geometry/shape.js";
import type { Shape } from "../model/shape.js";
import type { ShapeStore } from "../model/store.js";
import { EMPTY_OVERLAY, Renderer } from "../renderer/renderer.js";
import type { CanvasTheme, ImageProvider } from "../theme.js";
import { SvgContext, type SvgContextOptions } from "./svg-context.js";

/** Rand um den exportierten Bereich (Weltpixel) – Platz für Frame-Titel und Schatten */
export const EXPORT_PADDING = 32;

/** Bereich einer Auswahl bzw. des ganzen Boards (mit Rand) oder null, wenn leer. */
export function exportBox(store: ShapeStore, ids?: readonly string[]): Box | null {
  const shapes: Shape[] = ids
    ? ids.map((id) => store.get(id)).filter((s): s is Shape => !!s)
    : [...store.sorted()];
  // Ausgewählte Frames bringen ihren Inhalt mit
  const box = unionBoxes(shapes.map((s) => shapeBounds(s, store.lookup)));
  if (!box) return null;
  return {
    minX: box.minX - EXPORT_PADDING,
    minY: box.minY - EXPORT_PADDING,
    maxX: box.maxX + EXPORT_PADDING,
    maxY: box.maxY + EXPORT_PADDING,
  };
}

/** Größe in Pixeln bei `scale` – null, wenn sie `exportMaxPixels` übersteigt. */
export function exportSize(box: Box, scale: number): { width: number; height: number } | null {
  const width = Math.ceil((box.maxX - box.minX) * scale);
  const height = Math.ceil((box.maxY - box.minY) * scale);
  if (width < 1 || height < 1 || width * height > TECH_LIMITS.exportMaxPixels) return null;
  return { width, height };
}

/** Bild-IDs der Formen im Bereich – vor dem Export laden, sonst bleiben Platzhalter. */
export function imageIdsIn(store: ShapeStore, box: Box): string[] {
  return store
    .search(box)
    .filter((s): s is Extract<Shape, { type: "image" }> => s.type === "image")
    .map((s) => s.assetId);
}

/**
 * Zeichnet den Bereich ohne Raster und Auswahl auf ein Canvas (PNG/PDF). `scale` 2 = doppelte
 * Auflösung. Das Canvas bekommt die passende Größe.
 */
export function renderRaster(
  canvas: HTMLCanvasElement,
  store: ShapeStore,
  theme: CanvasTheme,
  box: Box,
  scale: number,
  images?: ImageProvider,
): HTMLCanvasElement {
  const renderer = new Renderer(canvas);
  renderer.setFont(theme.fontFamily);
  renderer.resize(box.maxX - box.minX, box.maxY - box.minY, scale);
  const camera: Camera = { x: box.minX, y: box.minY, z: 1 };
  renderer.render(store, camera, theme, EMPTY_OVERLAY, { grid: false, images });
  return canvas;
}

/** Bereich als SVG-Dokument (Vektoren, Text als Text, Bilder eingebettet). */
export function renderSvg(
  store: ShapeStore,
  theme: CanvasTheme,
  box: Box,
  options: SvgContextOptions & { images?: ImageProvider },
): string {
  const ctx = new SvgContext(options);
  const renderer = new Renderer(null, ctx as unknown as CanvasRenderingContext2D);
  renderer.setFont(theme.fontFamily);
  const width = box.maxX - box.minX;
  const height = box.maxY - box.minY;
  renderer.resize(width, height, 1);
  renderer.render(store, { x: box.minX, y: box.minY, z: 1 }, theme, EMPTY_OVERLAY, {
    grid: false,
    images: options.images,
  });
  return ctx.toSvg(width, height);
}
