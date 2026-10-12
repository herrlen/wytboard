import type { PaletteColor } from "./model/shape.js";

/**
 * Farben und Schrift für die Darstellung. Die Engine enthält keine eigenen Farbwerte – die
 * Web-App liest sie aus den Design-Tokens (CSS-Variablen) und reicht sie hier herein.
 */
export interface CanvasTheme {
  background: string;
  grid: string;
  selection: string;
  selectionFill: string;
  snap: string;
  handle: string;
  palette: Readonly<Record<PaletteColor, string>>;
  /** CSS-Schriftfamilie für Canvas und Text-Overlay */
  fontFamily: string;
  /** Textfarbe auf Stickies (Stickies bleiben auch im Dunkelmodus hell) */
  stickyText: string;
  stickyShadow: string;
  frameFill: string;
  frameStroke: string;
  frameTitle: string;
  imagePlaceholder: string;
  /** Schrift und Umriss auf farbigen Präsenz-Elementen (Cursor-Schild) */
  presenceText: string;
}

/**
 * Liefert Bilder zu Asset-IDs. Die Engine lädt nichts selbst (keine API, ADR-001): Die Web-App
 * lädt das Bild und ruft `onLoad`, sobald es da ist.
 */
export interface ImageProvider {
  get(assetId: string, onLoad: () => void): CanvasImageSource | null;
}
