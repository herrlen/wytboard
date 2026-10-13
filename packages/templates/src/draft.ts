import {
  MIND_BRANCH_COLORS,
  MIND_NODE_FONT,
  MIND_ROOT_FONT,
  layoutKanban,
  layoutMindmap,
  mindNodeSize,
  type MindNodeInfo,
  type PaletteColor,
  type Route,
  type Shape,
  type StickyColor,
} from "@wytboard/canvas";

/** Größe eines Stickys in Vorlagen (etwas kleiner als beim Zeichnen, damit mehr in Frames passt). */
export const STICKY = 160;
export const GAP = 24;
/** Innenabstand eines Frames zu seinem Inhalt */
export const INSET = 32;

const LINE_HEIGHT = 1.3;
const TEXT_PADDING = 4;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type FrameShape = Extract<Shape, { type: "frame" }>;

/** Knoten einer Mindmap für den Baukasten; Unterpunkte als Text oder weiterer Baum. */
export interface MindTree {
  text: string;
  children?: readonly MindTree[];
}

/**
 * Baukasten für Vorlagen: erzeugt fertige Formen mit lokalen IDs. Beim Einfügen vergibt das
 * Board neue IDs und Ebenen (Board.insertShapes); Frame-Zugehörigkeit und angedockte Pfeile
 * bleiben dabei erhalten. Formen landen automatisch im Frame, in dem ihr Mittelpunkt liegt.
 */
export class Draft {
  private readonly shapes: Shape[] = [];
  private readonly frames: FrameShape[] = [];
  private next = 0;

  private id(): string {
    return `t${++this.next}`;
  }

  private parentOf(x: number, y: number, w: number, h: number): string | undefined {
    const cx = x + w / 2;
    const cy = y + h / 2;
    for (let i = this.frames.length - 1; i >= 0; i--) {
      const f = this.frames[i]!;
      if (cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h) return f.id;
    }
    return undefined;
  }

  private add<S extends Shape>(shape: S): string {
    const parentId =
      shape.type === "frame" || shape.type === "connector"
        ? undefined
        : this.parentOf(shape.x, shape.y, shape.w, shape.h);
    this.shapes.push(parentId ? { ...shape, parentId } : shape);
    return shape.id;
  }

  frame(r: Rect, name: string): string {
    const shape: FrameShape = {
      id: this.id(),
      type: "frame",
      index: "a0",
      rotation: 0,
      ...r,
      name,
    };
    this.frames.push(shape);
    return this.add(shape);
  }

  sticky(x: number, y: number, text: string, color: StickyColor = "yellow", size = STICKY): string {
    return this.add({
      id: this.id(),
      type: "sticky",
      index: "a0",
      rotation: 0,
      x,
      y,
      w: size,
      h: size,
      color,
      text,
    });
  }

  /** Text mit fester Breite; Höhe aus der Zeilenzahl (Umbruch nur an \n). */
  text(x: number, y: number, text: string, opts: { size?: number; w?: number } = {}): string {
    const fontSize = opts.size ?? 24;
    const lines = text.split("\n").length;
    return this.add({
      id: this.id(),
      type: "text",
      index: "a0",
      rotation: 0,
      x,
      y,
      w: opts.w ?? 600,
      h: lines * fontSize * LINE_HEIGHT + TEXT_PADDING * 2,
      text,
      fontSize,
      color: "stroke",
      autoWidth: false,
    });
  }

  box(
    r: Rect,
    text = "",
    opts: {
      fill?: PaletteColor | "none";
      shape?: "rect" | "ellipse" | "diamond";
      size?: number;
    } = {},
  ): string {
    return this.add({
      id: this.id(),
      type: opts.shape ?? "rect",
      index: "a0",
      rotation: 0,
      ...r,
      fill: opts.fill ?? "fill",
      stroke: "stroke",
      strokeWidth: 2,
      text,
      fontSize: opts.size ?? 18,
    });
  }

  /** Pfeil zwischen zwei Formen (an den Rändern angedockt), optional beschriftet. */
  arrow(
    from: string,
    to: string,
    opts: { label?: string; dash?: boolean; route?: Route } = {},
  ): string {
    const a = this.shapes.find((s) => s.id === from);
    const b = this.shapes.find((s) => s.id === to);
    if (!a || !b) throw new Error(`Pfeil: Form fehlt (${from} → ${to})`);
    const end = (s: Shape) => ({
      shapeId: s.id,
      ax: 0.5,
      ay: 0.5,
      float: true,
      x: s.x + s.w / 2,
      y: s.y + s.h / 2,
    });
    return this.add({
      id: this.id(),
      type: "connector",
      index: "a0",
      rotation: 0,
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      start: end(a),
      end: end(b),
      stroke: "stroke",
      strokeWidth: 2,
      startHead: "none",
      endHead: "arrow",
      ...(opts.label ? { label: opts.label } : {}),
      ...(opts.dash ? { dash: true } : {}),
      ...(opts.route && opts.route !== "straight" ? { route: opts.route } : {}),
    });
  }

  /**
   * Kanban-Board mit Spalten und Karten (echtes Kanban-Objekt: Frame mit Spalten, Karten sind
   * Stickies mit Spalte). Gibt die ID des Boards zurück.
   */
  kanban(
    origin: { x: number; y: number },
    name: string,
    columns: readonly { name: string; cards: readonly { text: string; color?: StickyColor }[] }[],
  ): string {
    const kanban = { columns: columns.map((c, i) => ({ id: `col${i + 1}`, name: c.name })) };
    const cards = columns.flatMap((c, i) =>
      c.cards.map((card, j) => ({ ...card, id: this.id(), column: `col${i + 1}`, order: j })),
    );
    const layout = layoutKanban(
      { ...origin, kanban },
      cards.map((c) => ({ id: c.id, x: 0, y: c.order, w: 1, h: 1, column: c.column })),
    );
    const frameId = this.frame({ ...origin, w: layout.w, h: layout.h }, name);
    const frame = this.frames.find((f) => f.id === frameId)!;
    frame.kanban = kanban;
    for (const c of cards) {
      const p = layout.cards.get(c.id)!;
      this.shapes.push({
        id: c.id,
        type: "sticky",
        index: "a0",
        rotation: 0,
        x: p.x,
        y: p.y,
        w: p.w,
        h: p.h,
        color: c.color ?? "yellow",
        text: c.text,
        parentId: frameId,
        column: c.column,
      });
    }
    return frameId;
  }

  /**
   * Mindmap mit Auto-Layout (echte Mindmap-Knoten). Hauptäste abwechselnd rechts und links,
   * je Ast eigene Farbe, beliebig tief. Ohne `measure` sind die Größen geschätzt; beim ersten
   * Bearbeiten misst der Editor nach.
   */
  mindmap(
    at: { x: number; y: number },
    root: string,
    branches: readonly MindTree[],
    measure: (text: string, fontSize: number) => number = (text, fontSize) =>
      text.length * fontSize * 0.55,
  ): string {
    const all: Shape[] = [];
    const node = (
      text: string,
      fontSize: number,
      fill: PaletteColor,
      mind: { parent: string | null; side?: "left" | "right" },
      order: number,
    ) => {
      const size = mindNodeSize({ text, fontSize }, measure);
      const s: Shape = {
        id: this.id(),
        type: "rect",
        index: "a0",
        rotation: 0,
        x: at.x,
        // Startlage bestimmt nur die Reihenfolge unter Geschwistern
        y: at.y + order,
        ...size,
        fill,
        stroke: "stroke",
        strokeWidth: mind.parent ? 0 : 2,
        text,
        fontSize,
        mind,
      };
      this.shapes.push(s);
      all.push(s);
      return s;
    };
    const subtree = (tree: MindTree, parent: string, fill: PaletteColor, order: number) => {
      const s = node(tree.text, MIND_NODE_FONT, fill, { parent }, order);
      (tree.children ?? []).forEach((c, j) => subtree(c, s.id, fill, j));
    };
    const rootShape = node(root, MIND_ROOT_FONT, "fill", { parent: null }, 0);
    rootShape.w = Math.max(rootShape.w, 140);
    branches.forEach((b, i) => {
      const color = MIND_BRANCH_COLORS[i % MIND_BRANCH_COLORS.length]!;
      const side = i % 2 === 0 ? "right" : "left";
      const branch = node(b.text, MIND_NODE_FONT, color, { parent: rootShape.id, side }, i);
      (b.children ?? []).forEach((c, j) => subtree(c, branch.id, color, j));
    });
    const infos: MindNodeInfo[] = all.map((s) => {
      const mind = s.type === "rect" ? s.mind! : { parent: null };
      return {
        id: s.id,
        x: s.x,
        y: s.y,
        w: s.w,
        h: s.h,
        parent: mind.parent,
        ...(mind.side ? { side: mind.side } : {}),
      };
    });
    const pos = layoutMindmap(rootShape.id, infos);
    for (const s of all) Object.assign(s, pos.get(s.id));
    return rootShape.id;
  }

  /**
   * Stickies im Raster innerhalb eines Bereichs (Frame-Inhalt), zeilenweise von links oben.
   * Die Spaltenzahl ergibt sich aus der Breite.
   */
  stickies(area: Rect, texts: readonly string[], color: StickyColor = "yellow", size = STICKY) {
    const cols = Math.max(1, Math.floor((area.w - INSET * 2 + GAP) / (size + GAP)));
    return texts.map((text, i) =>
      this.sticky(
        area.x + INSET + (i % cols) * (size + GAP),
        area.y + INSET + Math.floor(i / cols) * (size + GAP),
        text,
        color,
        size,
      ),
    );
  }

  /** Nebeneinander liegende Frames gleicher Größe (Spalten). Gibt die Rahmen zurück. */
  columns(origin: { x: number; y: number }, names: readonly string[], w: number, h: number) {
    return names.map((name, i) => {
      const r = { x: origin.x + i * (w + GAP * 2), y: origin.y, w, h };
      this.frame(r, name);
      return r;
    });
  }

  /** Frames in einem Raster (z. B. 2 × 2 für SWOT). */
  grid(
    origin: { x: number; y: number },
    names: readonly string[],
    cols: number,
    w: number,
    h: number,
  ) {
    return names.map((name, i) => {
      const r = {
        x: origin.x + (i % cols) * (w + GAP * 2),
        y: origin.y + Math.floor(i / cols) * (h + GAP * 2),
        w,
        h,
      };
      this.frame(r, name);
      return r;
    });
  }

  build(): Shape[] {
    return [...this.shapes];
  }
}

/** Platz unter einer Überschrift im Frame (für Stickies). */
export function below(r: Rect, offset: number): Rect {
  return { x: r.x, y: r.y + offset, w: r.w, h: r.h - offset };
}
