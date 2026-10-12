import type { CanvasTheme, PaletteColor } from "@wytboard/canvas";

/** Design-Token je Farbschlüssel der Engine (CLAUDE.md, Regel 3). */
export const PALETTE_TOKENS: Record<PaletteColor, string> = {
  fill: "--color-canvas-shape-fill",
  stroke: "--color-canvas-shape-stroke",
  yellow: "--color-sticky-yellow",
  orange: "--color-sticky-orange",
  pink: "--color-sticky-pink",
  violet: "--color-sticky-violet",
  blue: "--color-sticky-blue",
  green: "--color-sticky-green",
};

/** Liest Farben und Schrift aus den CSS-Variablen – im Hell- wie im Dunkelmodus. */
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
    // Inter kommt über next/font; die aufgelöste Familie steht am body
    fontFamily: getComputedStyle(document.body).fontFamily || "sans-serif",
    stickyText: v("--color-canvas-sticky-text"),
    stickyShadow: v("--color-canvas-sticky-shadow"),
    frameFill: v("--color-canvas-frame-fill"),
    frameStroke: v("--color-canvas-frame-stroke"),
    frameTitle: v("--color-canvas-frame-title"),
    imagePlaceholder: v("--color-canvas-image-placeholder"),
    presenceText: v("--color-presence-text"),
  };
}

export const PRESENCE_COLORS = 8;

/** Präsenzfarbe (1..8) stabil aus einer Nutzer- bzw. Gast-ID. */
export function presenceColorIndex(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return (Math.abs(hash) % PRESENCE_COLORS) + 1;
}

export function readPresenceColor(index: number): string {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(`--color-presence-${index}`)
    .trim();
}
