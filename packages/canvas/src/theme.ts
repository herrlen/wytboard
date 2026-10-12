import type { PaletteColor } from "./model/shape.js";

/**
 * Farben für die Darstellung. Die Engine enthält keine eigenen Farbwerte – die Web-App liest sie
 * aus den Design-Tokens (CSS-Variablen) und reicht sie hier herein.
 */
export interface CanvasTheme {
  background: string;
  grid: string;
  selection: string;
  selectionFill: string;
  snap: string;
  handle: string;
  palette: Readonly<Record<PaletteColor, string>>;
}
