import { getStroke } from "perfect-freehand";
import { fitBox, viewportBox, type Camera } from "../camera.js";
import type { Box } from "../geometry/box.js";
import {
  arrowHeadSize,
  connectorPath,
  headBase,
  LABEL_FONT_SIZE,
  pointOnPath,
  samplePath,
  shapeCorners,
  type LinePath,
  shapeBounds,
} from "../geometry/shape.js";
import type { Vec } from "../geometry/vec.js";
import type { Guide } from "../interaction/snap.js";
import {
  handlePosition,
  rotateHandlePosition,
  type Frame,
  type Handle,
} from "../interaction/transform.js";
import {
  KANBAN_COLUMN_W,
  KANBAN_FOOTER,
  KANBAN_CARD_MAX_FONT,
  KANBAN_HEADER,
  KANBAN_PAD,
  KANBAN_TITLE_FONT,
  type KanbanFrame,
} from "../kanban.js";
import { mindEdge } from "../mindmap.js";
import {
  isMindNode,
  type DrawPoint,
  type DrawShape,
  type PaletteColor,
  type Shape,
} from "../model/shape.js";
import { FRAME_TITLE_PX, type ShapeStore } from "../model/store.js";
import type { PeerPresence } from "../presence.js";
import type { CanvasTheme, ImageProvider } from "../theme.js";
import {
  fitText,
  layoutText,
  SHAPE_TEXT_PADDING,
  STICKY_PADDING,
  TEXT_PADDING,
  type TextLayout,
} from "./text.js";

/** Rasterabstand in Weltpixeln. */
export const GRID_SIZE = 20;
/** Größe der Griffe und Abstand des Drehgriffs in Bildschirmpixeln. */
export const HANDLE_SIZE = 8;
export const ROTATE_HANDLE_OFFSET = 24;

/** Unterhalb dieser Bildschirmgröße wird eine Form nur als Fläche gezeichnet (LOD). */
const LOD_PX = 2;
/** Text unterhalb dieser Bildschirmgröße wird nicht gezeichnet. */
const MIN_TEXT_PX = 3;
const MIN_GRID_PX = 10;
const MAX_GRID_DOTS = 20_000;
const FRAME_TITLE_FONT_PX = 12;

export interface Overlay {
  frame: Frame | null;
  /** Sichtbare Größen-Griffe (leer im Lesemodus und während einer Geste) */
  handles: readonly Handle[];
  rotateHandle: boolean;
  /** Bei genau einem ausgewählten Konnektor: dessen Endpunkte statt Rahmen */
  lineEnds: [Vec, Vec] | null;
  selected: readonly Shape[];
  hover: Shape | null;
  marquee: Box | null;
  guides: readonly Guide[];
  /** Freihand-Strich, der gerade gezeichnet wird (Weltkoordinaten) */
  drawPreview: { points: DrawPoint[]; color: PaletteColor; size: number; pen: boolean } | null;
  /** Andock-Ziel beim Ziehen eines Konnektors */
  bind: { target: Shape; anchors: Vec[]; active: Vec | null } | null;
  /** Andere Personen: Cursor und Auswahl */
  peers: readonly PeerPresence[];
  /** „+“-Griffe für Nachbar-Stickys und Mindmap-Äste (Weltkoordinaten) */
  plus: readonly Vec[];
  /** Spalten-Griffe am ausgewählten Kanban-Board */
  kanbanMarks: readonly { at: Vec; kind: "add" | "remove" }[];
  /** Zahlen an Formen (Voting) */
  badges?: ReadonlyMap<string, { count: number; highlight: boolean }> | null;
  /** Präsentation: alles außerhalb dieser Form abdunkeln */
  spotlight?: Shape | null;
}

export const EMPTY_OVERLAY: Overlay = {
  frame: null,
  handles: [],
  rotateHandle: false,
  lineEnds: null,
  selected: [],
  hover: null,
  marquee: null,
  guides: [],
  drawPreview: null,
  bind: null,
  peers: [],
  plus: [],
  kanbanMarks: [],
};

export interface RenderOptions {
  grid: boolean;
  images?: ImageProvider;
  onImageLoad?: () => void;
  /** Form, deren Text gerade im Overlay bearbeitet wird – Text nicht doppelt zeichnen */
  editingId?: string | null;
  /** Name zu einer Autor-ID (Stickies mit `showAuthor`) */
  resolveAuthor?: (id: string) => string | null;
  /** Kanban-Spalte, deren Name gerade bearbeitet wird */
  editingColumn?: string | null;
  /** Bearbeiten erlaubt – sonst keine „+ Karte“-Zeilen */
  editable?: boolean;
  /** Text der „+ Karte“-Zeile (ohne „+“) */
  addCardLabel?: string;
}

/** Anteil der Sticky-Höhe, den die Autorzeile unten belegt. */
export const STICKY_AUTHOR_SHARE = 0.12;
/** Durchmesser der „+“-Griffe in Bildschirmpixeln. */
const PLUS_SIZE = 18;
/** Zahlen an Formen (Voting): Mindestradius und Schriftgröße in Bildschirmpixeln */
const BADGE_RADIUS = 12;
const BADGE_FONT = 12;

/** Freihand-Umriss (perfect-freehand) als Pfad in lokalen Koordinaten der Form. */
/** SVG-Pfaddaten zu Freihand-Pfaden (für den SVG-Export, Path2D lässt sich nicht auslesen) */
export const pathData = new WeakMap<Path2D, string>();

const n2 = (v: number) => Math.round(v * 100) / 100;

export function drawPath(points: readonly DrawPoint[], size: number, pen: boolean): Path2D {
  const outline = getStroke(points as DrawPoint[], {
    size,
    thinning: 0.6,
    smoothing: 0.5,
    streamline: 0.5,
    simulatePressure: !pen,
    last: true,
  });
  const path = new Path2D();
  const first = outline[0];
  if (!first) return path;
  path.moveTo(first[0]!, first[1]!);
  const d = [`M${n2(first[0]!)} ${n2(first[1]!)}`];
  for (let i = 1; i < outline.length; i++) {
    const p = outline[i]!;
    const q = outline[(i + 1) % outline.length]!;
    const mx = (p[0]! + q[0]!) / 2;
    const my = (p[1]! + q[1]!) / 2;
    path.quadraticCurveTo(p[0]!, p[1]!, mx, my);
    d.push(`Q${n2(p[0]!)} ${n2(p[1]!)} ${n2(mx)} ${n2(my)}`);
  }
  path.closePath();
  pathData.set(path, `${d.join("")}Z`);
  return path;
}

/**
 * Zeichnet Raster, Formen und Auswahl mit Canvas2D.
 * Nur Formen im sichtbaren Ausschnitt werden gezeichnet (Abfrage über den rbush-Index).
 * Frames liegen immer unter allen anderen Formen.
 */
export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private fontFamily = "sans-serif";
  private layouts = new WeakMap<Shape, TextLayout>();
  private readonly paths = new WeakMap<DrawShape, Path2D>();
  /** Anzahl gezeichneter Formen im letzten Frame (für Tests und Messung) */
  lastDrawn = 0;

  /**
   * Zeichnet auf ein <canvas> – oder, für den SVG-Export, in einen Kontext mit derselben
   * Schnittstelle (`context`, dann ohne Canvas).
   */
  constructor(
    private readonly canvas: HTMLCanvasElement | null,
    context?: CanvasRenderingContext2D,
  ) {
    const ctx = context ?? canvas?.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas2D nicht verfügbar");
    this.ctx = ctx;
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    if (!this.canvas) return;
    this.canvas.width = Math.max(1, Math.round(width * dpr));
    this.canvas.height = Math.max(1, Math.round(height * dpr));
  }

  setFont(fontFamily: string): void {
    if (fontFamily === this.fontFamily) return;
    this.fontFamily = fontFamily;
    this.invalidateText();
  }

  /** Nach dem Laden einer Schrift: Zeilenumbrüche neu berechnen. */
  invalidateText(): void {
    this.layouts = new WeakMap();
  }

  /** Textbreite in Welteinheiten – auch für das Text-Overlay und die Autogröße. */
  readonly measure = (text: string, fontSize: number): number => {
    this.ctx.font = `${fontSize}px ${this.fontFamily}`;
    return this.ctx.measureText(text).width;
  };

  /** Zeilenumbruch und Schriftgröße einer Form, zwischengespeichert je Formobjekt. */
  textLayout(s: Shape): TextLayout | null {
    const cached = this.layouts.get(s);
    if (cached) return cached;
    let layout: TextLayout | null = null;
    if (s.type === "sticky") {
      const pad = s.w * STICKY_PADDING;
      const author = s.showAuthor && s.authorId ? s.h * STICKY_AUTHOR_SHARE : 0;
      // Kanban-Karten: einheitlich kleine Schrift statt „so groß wie möglich“
      const max = s.column ? KANBAN_CARD_MAX_FONT : undefined;
      layout = fitText(s.text, s.w - pad * 2, s.h - pad * 2 - author, this.measure, max);
    } else if (s.type === "text") {
      const width = s.autoWidth ? Infinity : s.w - TEXT_PADDING * 2;
      layout = layoutText(s.text, width, s.fontSize, this.measure);
    } else if ((s.type === "rect" || s.type === "ellipse") && s.text) {
      layout = layoutText(
        s.text,
        Math.max(1, s.w - SHAPE_TEXT_PADDING * 2),
        s.fontSize,
        this.measure,
      );
    } else if (s.type === "diamond" && s.text) {
      // In der Raute bleibt nur die mittlere Hälfte für Text
      layout = layoutText(
        s.text,
        Math.max(1, s.w / 2 - SHAPE_TEXT_PADDING),
        s.fontSize,
        this.measure,
      );
    } else if (s.type === "connector" && s.label) {
      layout = layoutText(s.label, Infinity, LABEL_FONT_SIZE, this.measure);
    }
    if (layout) this.layouts.set(s, layout);
    return layout;
  }

  render(
    store: ShapeStore,
    camera: Camera,
    theme: CanvasTheme,
    overlay: Overlay,
    options: RenderOptions,
  ): void {
    const { ctx, dpr } = this;
    this.setFont(theme.fontFamily);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = theme.background;
    ctx.fillRect(0, 0, this.width, this.height);
    if (options.grid) this.drawGrid(camera, theme);

    const visible = store.search(viewportBox(camera, this.width, this.height));
    this.lastDrawn = visible.length;
    const frames = visible.filter((s) => s.type === "frame");
    for (const s of frames) this.drawShape(s, store, camera, theme, options);
    this.drawMindEdges(store, camera, theme, viewportBox(camera, this.width, this.height));
    for (const s of visible)
      if (s.type !== "frame") this.drawShape(s, store, camera, theme, options);

    if (overlay.drawPreview) this.drawPreview(overlay.drawPreview, camera, theme);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawFrameTitles(store, camera, theme, options.editingId ?? null);
    this.drawOverlay(store, camera, theme, overlay);
  }

  private drawGrid(camera: Camera, theme: CanvasTheme): void {
    let step = GRID_SIZE;
    while (step * camera.z < MIN_GRID_PX) step *= 5;
    const px = step * camera.z;
    const cols = Math.ceil(this.width / px) + 1;
    const rows = Math.ceil(this.height / px) + 1;
    if (cols * rows > MAX_GRID_DOTS) return;
    const startX = (Math.ceil(camera.x / step) * step - camera.x) * camera.z;
    const startY = (Math.ceil(camera.y / step) * step - camera.y) * camera.z;
    const r = 0.75;
    const ctx = this.ctx;
    ctx.fillStyle = theme.grid;
    ctx.beginPath();
    for (let x = startX; x <= this.width; x += px) {
      for (let y = startY; y <= this.height; y += px) ctx.rect(x - r, y - r, r * 2, r * 2);
    }
    ctx.fill();
  }

  /** Welt → Gerätepixel ohne Drehung. */
  private worldTransform(camera: Camera): void {
    const k = this.dpr * camera.z;
    this.ctx.setTransform(k, 0, 0, k, -camera.x * k, -camera.y * k);
  }

  /** Welt → Gerätepixel inklusive Drehung um die Formmitte, als eine Matrix. */
  private shapeTransform(s: Shape, camera: Camera): void {
    const k = this.dpr * camera.z;
    const cx = s.x + s.w / 2;
    const cy = s.y + s.h / 2;
    const cos = Math.cos(s.rotation);
    const sin = Math.sin(s.rotation);
    this.ctx.setTransform(
      k * cos,
      k * sin,
      -k * sin,
      k * cos,
      k * (cx - (cos * cx - sin * cy) - camera.x),
      k * (cy - (sin * cx + cos * cy) - camera.y),
    );
  }

  private drawShape(
    s: Shape,
    store: ShapeStore,
    camera: Camera,
    theme: CanvasTheme,
    options: RenderOptions,
  ): void {
    const ctx = this.ctx;
    const palette = theme.palette;

    if (s.type === "connector") {
      this.worldTransform(camera);
      this.drawConnector(s, store, camera, theme, palette[s.stroke], options.editingId !== s.id);
      return;
    }

    this.shapeTransform(s, camera);
    if (Math.max(s.w, s.h) * camera.z < LOD_PX) {
      ctx.fillStyle = this.lodColor(s, theme);
      ctx.fillRect(s.x, s.y, Math.max(s.w, 1 / camera.z), Math.max(s.h, 1 / camera.z));
      return;
    }

    switch (s.type) {
      case "frame":
        ctx.fillStyle = theme.frameFill;
        ctx.fillRect(s.x, s.y, s.w, s.h);
        ctx.strokeStyle = theme.frameStroke;
        ctx.lineWidth = 1 / camera.z;
        ctx.strokeRect(s.x, s.y, s.w, s.h);
        if (s.kanban) this.drawKanban(s as KanbanFrame, store, camera, theme, options);
        return;
      case "sticky":
        ctx.fillStyle = theme.stickyShadow;
        ctx.fillRect(s.x + s.w * 0.01, s.y + s.h * 0.02, s.w, s.h);
        ctx.fillStyle = palette[s.color];
        ctx.fillRect(s.x, s.y, s.w, s.h);
        if (options.editingId !== s.id) this.drawText(s, camera, theme.stickyText, "center");
        if (s.showAuthor && s.authorId) this.drawAuthor(s, camera, theme, options);
        return;
      case "text":
        if (options.editingId !== s.id) this.drawText(s, camera, palette[s.color], "left");
        return;
      case "draw": {
        let path = this.paths.get(s);
        if (!path) this.paths.set(s, (path = drawPath(s.points, s.size, s.pen)));
        ctx.translate(s.x, s.y);
        ctx.fillStyle = palette[s.color];
        ctx.fill(path);
        return;
      }
      case "image": {
        const img = options.images?.get(s.assetId, options.onImageLoad ?? (() => {}));
        if (img) ctx.drawImage(img, s.x, s.y, s.w, s.h);
        else {
          ctx.fillStyle = theme.imagePlaceholder;
          ctx.fillRect(s.x, s.y, s.w, s.h);
        }
        return;
      }
      case "rect":
      case "ellipse":
      case "diamond": {
        ctx.lineWidth = s.strokeWidth;
        ctx.strokeStyle = palette[s.stroke];
        ctx.lineJoin = "round";
        ctx.beginPath();
        if (s.type === "rect" && s.mind) ctx.roundRect(s.x, s.y, s.w, s.h, Math.min(12, s.h / 2));
        else if (s.type === "rect") ctx.rect(s.x, s.y, s.w, s.h);
        else if (s.type === "diamond") {
          ctx.moveTo(s.x + s.w / 2, s.y);
          ctx.lineTo(s.x + s.w, s.y + s.h / 2);
          ctx.lineTo(s.x + s.w / 2, s.y + s.h);
          ctx.lineTo(s.x, s.y + s.h / 2);
          ctx.closePath();
        } else ctx.ellipse(s.x + s.w / 2, s.y + s.h / 2, s.w / 2, s.h / 2, 0, 0, Math.PI * 2);
        if (s.fill !== "none") {
          ctx.fillStyle = palette[s.fill];
          ctx.fill();
        }
        if (s.strokeWidth > 0) ctx.stroke();
        if (s.text && options.editingId !== s.id) {
          this.drawText(s, camera, palette.stroke, "center");
        }
        return;
      }
    }
  }

  /** Spalten, Kopfzeilen mit Name und Anzahl, „+ Karte“-Zeilen eines Kanban-Boards. */
  private drawKanban(
    k: KanbanFrame,
    store: ShapeStore,
    camera: Camera,
    theme: CanvasTheme,
    options: RenderOptions,
  ): void {
    const ctx = this.ctx;
    ctx.beginPath();
    for (let i = 1; i < k.kanban.columns.length; i++) {
      const x = k.x + i * KANBAN_COLUMN_W;
      ctx.moveTo(x, k.y);
      ctx.lineTo(x, k.y + k.h);
    }
    ctx.moveTo(k.x, k.y + KANBAN_HEADER);
    ctx.lineTo(k.x + k.w, k.y + KANBAN_HEADER);
    ctx.stroke();
    if (KANBAN_TITLE_FONT * camera.z < MIN_TEXT_PX) return;

    const counts = new Map<string, number>();
    for (const c of store.childrenOf(k.id))
      if (c.type === "sticky" && c.column) counts.set(c.column, (counts.get(c.column) ?? 0) + 1);
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = theme.frameTitle;
    const maxW = KANBAN_COLUMN_W - KANBAN_PAD * 2 - 40;
    k.kanban.columns.forEach((col, i) => {
      const x = k.x + i * KANBAN_COLUMN_W + KANBAN_PAD;
      if (!(options.editingId === k.id && options.editingColumn === col.id)) {
        ctx.font = `600 ${KANBAN_TITLE_FONT}px ${this.fontFamily}`;
        let name = col.name;
        while (name.length > 1 && ctx.measureText(name).width > maxW) name = name.slice(0, -1);
        if (name !== col.name) name = `${name.slice(0, -1)}…`;
        ctx.fillText(name, x, k.y + KANBAN_HEADER / 2);
        const w = ctx.measureText(name).width;
        ctx.font = `${KANBAN_TITLE_FONT * 0.85}px ${this.fontFamily}`;
        ctx.globalAlpha = 0.6;
        ctx.fillText(String(counts.get(col.id) ?? 0), x + w + 8, k.y + KANBAN_HEADER / 2);
        ctx.globalAlpha = 1;
      }
      if (options.editable && options.addCardLabel) {
        ctx.font = `${KANBAN_TITLE_FONT}px ${this.fontFamily}`;
        ctx.globalAlpha = 0.6;
        ctx.fillText(`+ ${options.addCardLabel}`, x, k.y + k.h - KANBAN_FOOTER / 2);
        ctx.globalAlpha = 1;
      }
    });
  }

  /** Äste aller Mindmaps im Sichtbereich: Kurven vom Eltern- zum Kindknoten in der Astfarbe. */
  private drawMindEdges(store: ShapeStore, camera: Camera, theme: CanvasTheme, vp: Box): void {
    const nodes = store.allMindNodes();
    if (nodes.length === 0) return;
    const ctx = this.ctx;
    this.worldTransform(camera);
    ctx.lineCap = "round";
    for (const child of nodes) {
      if (!child.mind.parent) continue;
      const parent = store.get(child.mind.parent);
      if (!isMindNode(parent)) continue;
      const p = mindEdge(parent, child);
      const xs = [p.a.x, p.b.x, p.c1?.x ?? p.a.x, p.c2?.x ?? p.b.x];
      const ys = [p.a.y, p.b.y, p.c1?.y ?? p.a.y, p.c2?.y ?? p.b.y];
      if (
        Math.max(...xs) < vp.minX ||
        Math.min(...xs) > vp.maxX ||
        Math.max(...ys) < vp.minY ||
        Math.min(...ys) > vp.maxY
      )
        continue;
      const color = child.fill === "none" || child.fill === "fill" ? child.stroke : child.fill;
      ctx.strokeStyle = theme.palette[color];
      ctx.lineWidth = parent.mind.parent ? 2 : 3;
      this.strokePath(p);
    }
  }

  private lodColor(s: Shape, theme: CanvasTheme): string {
    switch (s.type) {
      case "sticky":
        return theme.palette[s.color];
      case "frame":
        return theme.frameFill;
      case "image":
        return theme.imagePlaceholder;
      case "rect":
      case "ellipse":
      case "diamond":
        return theme.palette[s.fill === "none" ? s.stroke : s.fill];
      case "text":
      case "draw":
        return theme.palette[s.color];
      case "connector":
        return theme.palette[s.stroke];
    }
  }

  /** Autorname klein unten links im Sticky. */
  private drawAuthor(
    s: Extract<Shape, { type: "sticky" }>,
    camera: Camera,
    theme: CanvasTheme,
    options: RenderOptions,
  ): void {
    const fontSize = s.h * STICKY_AUTHOR_SHARE * 0.6;
    if (fontSize * camera.z < MIN_TEXT_PX || !s.authorId) return;
    const name = options.resolveAuthor?.(s.authorId) ?? null;
    if (!name) return;
    const ctx = this.ctx;
    const pad = s.w * STICKY_PADDING;
    ctx.font = `${fontSize}px ${this.fontFamily}`;
    ctx.fillStyle = theme.stickyText;
    ctx.globalAlpha = 0.7;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    let text = name;
    const max = s.w - pad * 2;
    while (text.length > 1 && ctx.measureText(text).width > max) text = text.slice(0, -1);
    if (text !== name) text = `${text.slice(0, -1)}…`;
    ctx.fillText(text, s.x + pad, s.y + s.h - pad * 0.8);
    ctx.globalAlpha = 1;
  }

  /** Text im (bereits gesetzten) Formkoordinatensystem; Zeilen vertikal zentriert bzw. oben. */
  private drawText(s: Shape, camera: Camera, color: string, align: "left" | "center"): void {
    const layout = this.textLayout(s);
    if (!layout || layout.lines.length === 0) return;
    if (layout.fontSize * camera.z < MIN_TEXT_PX) return;
    const ctx = this.ctx;
    const lh = layout.fontSize * 1.3;
    ctx.font = `${layout.fontSize}px ${this.fontFamily}`;
    ctx.fillStyle = color;
    ctx.textBaseline = "middle";
    ctx.textAlign = align;
    const top = align === "left" ? s.y + TEXT_PADDING : s.y + (s.h - layout.height) / 2;
    const x = align === "left" ? s.x + TEXT_PADDING : s.x + s.w / 2;
    layout.lines.forEach((line, i) => ctx.fillText(line, x, top + lh * (i + 0.5)));
  }

  private drawConnector(
    s: Extract<Shape, { type: "connector" }>,
    store: ShapeStore,
    camera: Camera,
    theme: CanvasTheme,
    color: string,
    withLabel: boolean,
  ) {
    const ctx = this.ctx;
    const path = connectorPath(s, store.lookup);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = s.strokeWidth;
    ctx.lineCap = s.dash ? "butt" : "round";
    if (s.dash) ctx.setLineDash([s.strokeWidth * 4 + 2, s.strokeWidth * 3 + 2]);
    this.strokePath(path);
    ctx.setLineDash([]);
    const head = arrowHeadSize(s.strokeWidth);
    if (s.endHead === "arrow") this.arrowHead(headBase(path, "end"), path.b, head);
    if (s.startHead === "arrow") this.arrowHead(headBase(path, "start"), path.a, head);
    if (withLabel && s.label) this.drawLabel(s, pointOnPath(path, 0.5), camera, theme, color);
  }

  private strokePath(p: LinePath): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(p.a.x, p.a.y);
    if (p.c1 && p.c2) ctx.bezierCurveTo(p.c1.x, p.c1.y, p.c2.x, p.c2.y, p.b.x, p.b.y);
    else ctx.lineTo(p.b.x, p.b.y);
    ctx.stroke();
  }

  /** Beschriftung mittig auf der Linie, mit Hintergrund in Board-Farbe. */
  private drawLabel(
    s: Extract<Shape, { type: "connector" }>,
    at: Vec,
    camera: Camera,
    theme: CanvasTheme,
    color: string,
  ): void {
    const layout = this.textLayout(s);
    if (!layout || layout.lines.length === 0 || LABEL_FONT_SIZE * camera.z < MIN_TEXT_PX) return;
    const ctx = this.ctx;
    const lh = LABEL_FONT_SIZE * 1.3;
    const w = layout.width + 12;
    const h = layout.height + 6;
    ctx.fillStyle = theme.background;
    ctx.fillRect(at.x - w / 2, at.y - h / 2, w, h);
    ctx.font = `${LABEL_FONT_SIZE}px ${this.fontFamily}`;
    ctx.fillStyle = color;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    const top = at.y - layout.height / 2;
    layout.lines.forEach((line, i) => ctx.fillText(line, at.x, top + lh * (i + 0.5)));
  }

  private arrowHead(from: Vec, tip: Vec, size: number): void {
    const dx = tip.x - from.x;
    const dy = tip.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len === 0) return;
    const ux = dx / len;
    const uy = dy / len;
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(tip.x - ux * size - uy * size * 0.5, tip.y - uy * size + ux * size * 0.5);
    ctx.lineTo(tip.x - ux * size + uy * size * 0.5, tip.y - uy * size - ux * size * 0.5);
    ctx.closePath();
    ctx.fill();
  }

  private drawPreview(p: NonNullable<Overlay["drawPreview"]>, camera: Camera, theme: CanvasTheme) {
    this.worldTransform(camera);
    this.ctx.fillStyle = theme.palette[p.color];
    this.ctx.fill(drawPath(p.points, p.size, p.pen));
  }

  private toScreen(camera: Camera, p: Vec): Vec {
    return { x: (p.x - camera.x) * camera.z, y: (p.y - camera.y) * camera.z };
  }

  /** Frame-Titel in fester Bildschirmgröße über der linken oberen Ecke. */
  private drawFrameTitles(
    store: ShapeStore,
    camera: Camera,
    theme: CanvasTheme,
    editingId: string | null,
  ) {
    const ctx = this.ctx;
    const vp = viewportBox(camera, this.width, this.height);
    ctx.font = `500 ${FRAME_TITLE_FONT_PX}px ${this.fontFamily}`;
    ctx.fillStyle = theme.frameTitle;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    for (const f of store.allFrames()) {
      if (f.id === editingId || !f.name) continue;
      if (
        f.x > vp.maxX ||
        f.x + f.w < vp.minX ||
        f.y < vp.minY ||
        f.y > vp.maxY + FRAME_TITLE_PX / camera.z
      )
        continue;
      const p = this.toScreen(camera, { x: f.x, y: f.y });
      const maxWidth = Math.max(0, f.w * camera.z);
      let name = f.name;
      if (ctx.measureText(name).width > maxWidth) {
        while (name.length > 1 && ctx.measureText(`${name}…`).width > maxWidth)
          name = name.slice(0, -1);
        name = `${name}…`;
      }
      ctx.fillText(name, p.x, p.y - 6);
    }
  }

  private outline(s: Shape, store: ShapeStore, camera: Camera): void {
    const ctx = this.ctx;
    ctx.beginPath();
    if (s.type === "connector") {
      samplePath(connectorPath(s, store.lookup)).forEach((w, i) => {
        const p = this.toScreen(camera, w);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
    } else if (s.type === "diamond") {
      const [nw, ne, se, sw] = shapeCorners(s);
      const mid = (a: Vec, b: Vec) =>
        this.toScreen(camera, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      this.polygon([mid(nw, ne), mid(ne, se), mid(se, sw), mid(sw, nw)]);
    } else if (s.type === "ellipse") {
      const c = this.toScreen(camera, { x: s.x + s.w / 2, y: s.y + s.h / 2 });
      ctx.ellipse(c.x, c.y, (s.w / 2) * camera.z, (s.h / 2) * camera.z, s.rotation, 0, Math.PI * 2);
    } else {
      this.polygon(shapeCorners(s).map((p) => this.toScreen(camera, p)));
    }
    ctx.stroke();
  }

  private polygon(points: readonly Vec[]): void {
    points.forEach((p, i) => (i === 0 ? this.ctx.moveTo(p.x, p.y) : this.ctx.lineTo(p.x, p.y)));
    this.ctx.closePath();
  }

  private handle(p: Vec, round = false): void {
    const ctx = this.ctx;
    const h = HANDLE_SIZE;
    ctx.beginPath();
    if (round) ctx.arc(p.x, p.y, h / 2 + 1, 0, Math.PI * 2);
    else ctx.rect(p.x - h / 2, p.y - h / 2, h, h);
    ctx.fill();
    ctx.stroke();
  }

  /** Auswahl anderer Personen als farbiger Rahmen. */
  private drawPeerSelections(store: ShapeStore, camera: Camera, peers: readonly PeerPresence[]) {
    const ctx = this.ctx;
    ctx.lineWidth = 2;
    for (const peer of peers) {
      ctx.strokeStyle = peer.color;
      for (const id of peer.selection) {
        const s = store.get(id);
        if (s) this.outline(s, store, camera);
      }
    }
  }

  /** Cursor anderer Personen mit Namensschild (feste Bildschirmgröße). */
  private drawPeerCursors(camera: Camera, theme: CanvasTheme, peers: readonly PeerPresence[]) {
    const ctx = this.ctx;
    ctx.font = `600 11px ${this.fontFamily}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    for (const peer of peers) {
      if (!peer.cursor) continue;
      const p = this.toScreen(camera, peer.cursor);
      if (p.x < -20 || p.y < -20 || p.x > this.width + 20 || p.y > this.height + 20) continue;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, p.y + 16);
      ctx.lineTo(p.x + 4.5, p.y + 12);
      ctx.lineTo(p.x + 11, p.y + 12);
      ctx.closePath();
      ctx.fillStyle = peer.color;
      ctx.fill();
      ctx.strokeStyle = theme.presenceText;
      ctx.lineWidth = 1;
      ctx.stroke();
      const w = ctx.measureText(peer.name).width + 10;
      ctx.fillStyle = peer.color;
      ctx.beginPath();
      ctx.roundRect(p.x + 10, p.y + 16, w, 18, 4);
      ctx.fill();
      ctx.fillStyle = theme.presenceText;
      ctx.fillText(peer.name, p.x + 15, p.y + 25);
    }
  }

  /** Abdunkeln außerhalb der Form (Präsentation) – Hintergrundfarbe fast deckend darüber. */
  private drawSpotlight(s: Shape, store: ShapeStore, camera: Camera, theme: CanvasTheme): void {
    const box = shapeBounds(s, store.lookup);
    const a = this.toScreen(camera, { x: box.minX, y: box.minY });
    const b = this.toScreen(camera, { x: box.maxX, y: box.maxY });
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = theme.background;
    ctx.beginPath();
    ctx.rect(0, 0, this.width, this.height);
    ctx.rect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.fill("evenodd");
    ctx.restore();
  }

  /** Zahl oben rechts an der Form; eigene Beteiligung als gefüllter Kreis. */
  private drawBadges(
    badges: ReadonlyMap<string, { count: number; highlight: boolean }>,
    store: ShapeStore,
    camera: Camera,
    theme: CanvasTheme,
  ): void {
    const ctx = this.ctx;
    const vp = viewportBox(camera, this.width, this.height);
    ctx.font = `600 ${BADGE_FONT}px ${this.fontFamily}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const [id, badge] of badges) {
      const s = store.get(id);
      if (!s || badge.count <= 0) continue;
      const box = shapeBounds(s, store.lookup);
      if (box.maxX < vp.minX || box.minX > vp.maxX || box.maxY < vp.minY || box.minY > vp.maxY)
        continue;
      const p = this.toScreen(camera, { x: box.maxX, y: box.minY });
      const label = String(badge.count);
      const r = Math.max(BADGE_RADIUS, ctx.measureText(label).width / 2 + 6);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = badge.highlight ? theme.selection : theme.handle;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = theme.selection;
      ctx.stroke();
      ctx.fillStyle = badge.highlight ? theme.presenceText : theme.selection;
      ctx.fillText(label, p.x, p.y + 0.5);
    }
    ctx.textAlign = "start";
    ctx.textBaseline = "alphabetic";
  }

  private drawOverlay(store: ShapeStore, camera: Camera, theme: CanvasTheme, o: Overlay): void {
    const ctx = this.ctx;
    if (o.spotlight) this.drawSpotlight(o.spotlight, store, camera, theme);
    if (o.badges && o.badges.size > 0) this.drawBadges(o.badges, store, camera, theme);
    if (o.peers.length > 0) this.drawPeerSelections(store, camera, o.peers);
    ctx.lineCap = "butt";
    ctx.strokeStyle = theme.selection;
    ctx.lineWidth = 1.5;

    if (o.hover && !o.selected.some((s) => s.id === o.hover?.id))
      this.outline(o.hover, store, camera);
    ctx.lineWidth = 1;
    if (o.selected.length > 1) for (const s of o.selected) this.outline(s, store, camera);

    if (o.bind) {
      ctx.lineWidth = 2;
      this.outline(o.bind.target, store, camera);
      ctx.fillStyle = theme.handle;
      ctx.lineWidth = 1.5;
      for (const a of o.bind.anchors) this.handle(this.toScreen(camera, a), true);
      if (o.bind.active) {
        ctx.fillStyle = theme.selection;
        this.handle(this.toScreen(camera, o.bind.active), true);
      }
    }

    if (o.lineEnds) {
      ctx.fillStyle = theme.handle;
      ctx.lineWidth = 1.5;
      for (const p of o.lineEnds) this.handle(this.toScreen(camera, p), true);
    } else if (o.frame) {
      const f = o.frame;
      const corners = (["nw", "ne", "se", "sw"] as const).map((h) =>
        this.toScreen(camera, handlePosition(f, h)),
      );
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      this.polygon(corners);
      ctx.stroke();
      ctx.fillStyle = theme.handle;
      const small = Math.min(f.w, f.h) * camera.z < HANDLE_SIZE * 4;
      for (const h of o.handles) {
        if (small && h.length === 1) continue;
        this.handle(this.toScreen(camera, handlePosition(f, h)));
      }
      if (o.rotateHandle) {
        const top = this.toScreen(camera, handlePosition(f, "n"));
        const rot = this.toScreen(camera, rotateHandlePosition(f, ROTATE_HANDLE_OFFSET / camera.z));
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(rot.x, rot.y);
        ctx.stroke();
        this.handle(rot, true);
      }
    }

    if (o.plus.length > 0) {
      for (const at of o.plus) {
        const p = this.toScreen(camera, at);
        ctx.fillStyle = theme.handle;
        ctx.strokeStyle = theme.selection;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, PLUS_SIZE / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(p.x - 4.5, p.y);
        ctx.lineTo(p.x + 4.5, p.y);
        ctx.moveTo(p.x, p.y - 4.5);
        ctx.lineTo(p.x, p.y + 4.5);
        ctx.stroke();
      }
      ctx.strokeStyle = theme.selection;
    }

    for (const m of o.kanbanMarks) {
      const p = this.toScreen(camera, m.at);
      ctx.fillStyle = theme.handle;
      ctx.strokeStyle = theme.selection;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLUS_SIZE / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      if (m.kind === "add") {
        ctx.moveTo(p.x - 4.5, p.y);
        ctx.lineTo(p.x + 4.5, p.y);
        ctx.moveTo(p.x, p.y - 4.5);
        ctx.lineTo(p.x, p.y + 4.5);
      } else {
        ctx.moveTo(p.x - 3.5, p.y - 3.5);
        ctx.lineTo(p.x + 3.5, p.y + 3.5);
        ctx.moveTo(p.x + 3.5, p.y - 3.5);
        ctx.lineTo(p.x - 3.5, p.y + 3.5);
      }
      ctx.stroke();
    }

    if (o.marquee) {
      const a = this.toScreen(camera, { x: o.marquee.minX, y: o.marquee.minY });
      const b = this.toScreen(camera, { x: o.marquee.maxX, y: o.marquee.maxY });
      ctx.fillStyle = theme.selectionFill;
      ctx.lineWidth = 1;
      ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
      ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    }

    if (o.guides.length > 0) {
      ctx.strokeStyle = theme.snap;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const g of o.guides) {
        const a = this.toScreen(
          camera,
          g.axis === "x" ? { x: g.pos, y: g.from } : { x: g.from, y: g.pos },
        );
        const b = this.toScreen(
          camera,
          g.axis === "x" ? { x: g.pos, y: g.to } : { x: g.to, y: g.pos },
        );
        ctx.moveTo(Math.round(a.x) + 0.5, Math.round(a.y) + 0.5);
        ctx.lineTo(Math.round(b.x) + 0.5, Math.round(b.y) + 0.5);
      }
      ctx.stroke();
    }

    if (o.peers.length > 0) this.drawPeerCursors(camera, theme, o.peers);
  }
}

/**
 * Vorschaubild: zeichnet den gesamten Inhalt eingepasst in width × height, ohne Raster und Auswahl.
 * Gibt null zurück, wenn das Board leer ist.
 */
export function renderThumbnail(
  canvas: HTMLCanvasElement,
  store: ShapeStore,
  theme: CanvasTheme,
  content: Box | null,
  width: number,
  height: number,
  images?: ImageProvider,
): HTMLCanvasElement | null {
  if (!content) return null;
  const renderer = new Renderer(canvas);
  renderer.resize(width, height, 1);
  const camera = fitBox(content, width, height, 16);
  renderer.render(store, camera, theme, EMPTY_OVERLAY, { grid: false, images });
  return canvas;
}
