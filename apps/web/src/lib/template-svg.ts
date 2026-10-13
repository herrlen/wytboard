import {
  Board,
  createBoardDoc,
  exportBox,
  renderSvg,
  type CanvasTheme,
  type PaletteColor,
} from "@wytboard/canvas";
import { findTemplate } from "@wytboard/templates";
import { PALETTE_TOKENS } from "../canvas/theme";

const cssVar = (token: string) => `var(${token})`;

/**
 * Theme aus CSS-Variablen statt fester Farben: Das SVG steht inline in der Seite und folgt so
 * den Design-Tokens – hell wie dunkel (CLAUDE.md, Regel 3).
 */
const THEME: CanvasTheme = {
  background: cssVar("--color-canvas-bg"),
  grid: cssVar("--color-canvas-grid"),
  selection: cssVar("--color-canvas-selection"),
  selectionFill: cssVar("--color-canvas-selection-fill"),
  snap: cssVar("--color-canvas-snap"),
  handle: cssVar("--color-canvas-handle"),
  palette: Object.fromEntries(
    Object.entries(PALETTE_TOKENS).map(([key, token]) => [key, cssVar(token)]),
  ) as Record<PaletteColor, string>,
  fontFamily: "var(--font-sans)",
  stickyText: cssVar("--color-canvas-sticky-text"),
  stickyShadow: cssVar("--color-canvas-sticky-shadow"),
  frameFill: cssVar("--color-canvas-frame-fill"),
  frameStroke: cssVar("--color-canvas-frame-stroke"),
  frameTitle: cssVar("--color-canvas-frame-title"),
  imagePlaceholder: cssVar("--color-canvas-image-placeholder"),
  presenceText: cssVar("--color-presence-text"),
};

/** Textbreite ohne Browser: grob geschätzt aus der Schriftgröße (reicht für Vorschauen). */
function estimateMeasure() {
  let size = 16;
  return {
    set font(font: string) {
      size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16);
    },
    get font() {
      return `${size}px sans-serif`;
    },
    measureText: (text: string) => ({ width: text.length * size * 0.55 }) as TextMetrics,
  } as unknown as CanvasRenderingContext2D;
}

/** fill/stroke mit CSS-Variablen aus den Attributen in (ein) style-Attribut verschieben. */
export function varsToStyle(svg: string): string {
  return svg.replace(
    /<([a-zA-Z]+)((?:\s[^>]*?)?)(\/?)>/g,
    (tag, name: string, attrs: string, end: string) => {
      const moved: string[] = [];
      let rest = attrs.replace(
        /\s(fill|stroke)="(var\([^"]+\))"/g,
        (_m, prop: string, value: string) => {
          moved.push(`${prop}:${value}`);
          return "";
        },
      );
      if (moved.length === 0) return tag;
      if (/\sstyle="/.test(rest))
        rest = rest.replace(
          /\sstyle="([^"]*)"/,
          (_m, css: string) => ` style="${css};${moved.join(";")}"`,
        );
      else rest += ` style="${moved.join(";")}"`;
      return `<${name}${rest}${end}>`;
    },
  );
}

const cache = new Map<string, string | null>();

/**
 * Vorschau einer Startvorlage als SVG (serverseitig, crawlbar, ohne JavaScript im Browser).
 * Farbattribute mit CSS-Variablen werden zu `style`, weil SVG-Attribute keine Variablen auflösen.
 */
export function templateSvg(slug: string): string | null {
  if (cache.has(slug)) return cache.get(slug)!;
  const template = findTemplate(slug);
  let svg: string | null = null;
  if (template) {
    const board = new Board(createBoardDoc());
    board.insertShapes(template.build());
    const box = exportBox(board.store);
    if (box) {
      svg = varsToStyle(
        renderSvg(board.store, THEME, box, { measure: estimateMeasure(), imageHref: () => null }),
      )
        // Inline in HTML: ohne XML-Kopf, für Screenreader verborgen (Text steht daneben)
        .replace(/^<\?xml[^>]*>\s*/, "")
        .replace(/<svg /, '<svg aria-hidden="true" preserveAspectRatio="xMidYMid meet" ');
    }
    board.destroy();
  }
  cache.set(slug, svg);
  return svg;
}
