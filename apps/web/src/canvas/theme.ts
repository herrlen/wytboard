import type { CanvasTheme, PaletteColor } from "@wytboard/canvas";

/** Design-Token je Farbschlüssel der Engine (CLAUDE.md, Regel 3). */
const PALETTE_TOKENS: Record<PaletteColor, string> = {
  fill: "--color-canvas-shape-fill",
  stroke: "--color-canvas-shape-stroke",
  yellow: "--color-sticky-yellow",
  orange: "--color-sticky-orange",
  pink: "--color-sticky-pink",
  violet: "--color-sticky-violet",
  blue: "--color-sticky-blue",
  green: "--color-sticky-green",
};

/** Liest die Canvas-Farben aus den CSS-Variablen – im Hell- wie im Dunkelmodus. */
export function readCanvasTheme(): CanvasTheme {
  const style = getComputedStyle(document.documentElement);
  const v = (name: string) => style.getPropertyValue(name).trim();
  const palette = Object.fromEntries(
    Object.entries(PALETTE_TOKENS).map(([key, token]) => [key, v(token)]),
  ) as Record<PaletteColor, string>;
  return {
    background: v("--color-canvas-bg"),
    grid: v("--color-canvas-grid"),
    selection: v("--color-canvas-selection"),
    selectionFill: v("--color-canvas-selection-fill"),
    snap: v("--color-canvas-snap"),
    handle: v("--color-canvas-handle"),
    palette,
  };
}
