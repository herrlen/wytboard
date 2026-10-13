import type { BoardSpec, SummaryResult } from "@wytboard/ai";
import { STICKY_COLORS, type Shape, type StickyColor } from "@wytboard/canvas";
import { mermaidToShapes } from "@wytboard/mermaid";
import { Draft, GAP, INSET, STICKY } from "@wytboard/templates";

/** Textbreite in Welteinheiten (im Browser: `editor.measureText`). */
export type Measure = (text: string, fontSize: number) => number;

const TITLE_SIZE = 32;
const TITLE_GAP = 96;
const FRAMES_PER_ROW = 3;
/** Zwei Stickies nebeneinander je Frame */
const FRAME_W = INSET * 2 + STICKY * 2 + GAP;

const colorAt = (i: number): StickyColor => STICKY_COLORS[i % STICKY_COLORS.length]!;

function frameHeight(items: number): number {
  const rows = Math.max(1, Math.ceil(items / 2));
  return INSET * 2 + rows * STICKY + (rows - 1) * GAP;
}

/** Frames mit Stickies, zeilenweise (Roadmap: eine Zeile, Gruppen: Raster). */
function framedGroups(
  d: Draft,
  groups: readonly { name: string; items: readonly string[] }[],
  perRow: number,
) {
  let y = 0;
  for (let row = 0; row < groups.length; row += perRow) {
    const line = groups.slice(row, row + perRow);
    const h = Math.max(...line.map((g) => frameHeight(g.items.length)));
    line.forEach((g, i) => {
      const area = { x: i * (FRAME_W + GAP * 2), y, w: FRAME_W, h };
      d.frame(area, g.name);
      d.stickies(area, g.items, colorAt(row + i));
    });
    y += h + GAP * 3;
  }
}

/**
 * KI-Beschreibung → fertige Formen (lokale IDs, Board.insertShapes vergibt neue). Das Layout
 * kommt aus den vorhandenen Bausteinen: Draft (Vorlagen) und Mermaid-Import.
 * Gibt null zurück, wenn der Mermaid-Text eines Flowcharts nicht lesbar ist.
 */
export function boardSpecToShapes(spec: BoardSpec, measure?: Measure): Shape[] | null {
  const d = new Draft();
  const title = () =>
    d.text(0, -TITLE_GAP, spec.title, {
      size: TITLE_SIZE,
      w: Math.max(400, (measure?.(spec.title, TITLE_SIZE) ?? spec.title.length * 18) + 40),
    });
  switch (spec.kind) {
    case "mindmap":
      d.mindmap({ x: 0, y: 0 }, spec.root, spec.branches, measure);
      return d.build();
    case "kanban":
      d.kanban(
        { x: 0, y: 0 },
        spec.title,
        spec.columns.map((c) => ({ name: c.name, cards: c.cards.map((text) => ({ text })) })),
      );
      return d.build();
    case "roadmap":
      title();
      framedGroups(
        d,
        spec.phases.map((p) => ({ name: p.name, items: p.items })),
        spec.phases.length,
      );
      return d.build();
    case "stickies":
      title();
      framedGroups(
        d,
        spec.groups.map((g) => ({ name: g.title, items: g.items })),
        FRAMES_PER_ROW,
      );
      return d.build();
    case "flowchart": {
      const result = mermaidToShapes(spec.mermaid, measure);
      if (!result.ok) return null;
      title();
      return [...d.build(), ...result.shapes];
    }
  }
}

/** Zusammenfassung als Frame mit Titel und Text. */
export function summaryToShapes(summary: SummaryResult, measure?: Measure): Shape[] {
  const width = 440;
  const fontSize = 18;
  const lineH = fontSize * 1.3;
  const textW = width - INSET * 2;
  // Höhe aus umbrochenen Zeilen (Text-Formen wachsen nicht von selbst in die Höhe)
  const lines = summary.summary
    .split("\n")
    .reduce(
      (n, line) =>
        n + Math.max(1, Math.ceil((measure?.(line, fontSize) ?? line.length * 10) / textW)),
      0,
    );
  const textH = lines * lineH + 8;
  const d = new Draft();
  d.frame({ x: 0, y: 0, w: width, h: textH + INSET * 2 }, summary.title);
  const id = d.text(INSET, INSET, summary.summary, { size: fontSize, w: textW });
  const shapes = d.build();
  const text = shapes.find((s) => s.id === id);
  if (text) text.h = textH;
  return shapes;
}

/** Neue Ideen als Stickies im Raster (drei je Zeile). */
export function ideasToShapes(ideas: readonly string[], color: StickyColor = "yellow"): Shape[] {
  const d = new Draft();
  ideas.forEach((text, i) =>
    d.sticky((i % 3) * (STICKY + GAP), Math.floor(i / 3) * (STICKY + GAP), text, color),
  );
  return d.build();
}
