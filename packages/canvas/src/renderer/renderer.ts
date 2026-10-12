import { viewportBox, type Camera } from "../camera.js";
import type { Box } from "../geometry/box.js";
import { linePoints, lineWorldPoints, shapeCorners } from "../geometry/shape.js";
import type { Vec } from "../geometry/vec.js";
import type { Guide } from "../interaction/snap.js";
import {
  HANDLES,
  handlePosition,
  rotateHandlePosition,
  type Frame,
} from "../interaction/transform.js";
import type { PaletteColor, Shape } from "../model/shape.js";
import type { ShapeStore } from "../model/store.js";
import type { CanvasTheme } from "../theme.js";

/** Rasterabstand in Weltpixeln. */
export const GRID_SIZE = 20;
/** Größe der Griffe und Abstand des Drehgriffs in Bildschirmpixeln. */
export const HANDLE_SIZE = 8;
export const ROTATE_HANDLE_OFFSET = 24;

/** Unterhalb dieser Bildschirmgröße wird eine Form nur als Fläche gezeichnet (LOD). */
const LOD_PX = 2;
const MIN_GRID_PX = 10;
const MAX_GRID_DOTS = 20_000;

export interface Overlay {
  frame: Frame | null;
  /** Griffe zeigen (nicht im Lesemodus, nicht während einer Geste) */
  handles: boolean;
  /** Bei genau einer ausgewählten Linie: deren Endpunkte statt Rahmen */
  lineEnds: [Vec, Vec] | null;
  selected: readonly Shape[];
  hover: Shape | null;
  marquee: Box | null;
  guides: readonly Guide[];
}

export interface RenderOptions {
  grid: boolean;
}

/**
 * Zeichnet Raster, Formen und Auswahl mit Canvas2D.
 * Nur Formen im sichtbaren Ausschnitt werden gezeichnet (Abfrage über den rbush-Index).
 */
export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private width = 0;
  private height = 0;
  private dpr = 1;
  /** Anzahl gezeichneter Formen im letzten Frame (für Tests und Messung) */
  lastDrawn = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("Canvas2D nicht verfügbar");
    this.ctx = ctx;
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(width * dpr));
    this.canvas.height = Math.max(1, Math.round(height * dpr));
  }

  render(
    store: ShapeStore,
    camera: Camera,
    theme: CanvasTheme,
    overlay: Overlay,
    options: RenderOptions,
  ): void {
    const { ctx, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = theme.background;
    ctx.fillRect(0, 0, this.width, this.height);
    if (options.grid) this.drawGrid(camera, theme);

    const visible = store.search(viewportBox(camera, this.width, this.height));
    this.lastDrawn = visible.length;
    for (const s of visible) this.drawShape(s, camera, theme.palette);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawOverlay(camera, theme, overlay);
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

  private drawShape(s: Shape, camera: Camera, palette: Readonly<Record<PaletteColor, string>>) {
    const ctx = this.ctx;
    const k = this.dpr * camera.z;
    const cx = s.x + s.w / 2;
    const cy = s.y + s.h / 2;
    const cos = Math.cos(s.rotation);
    const sin = Math.sin(s.rotation);
    // Welt → Gerätepixel inklusive Drehung um die Formmitte, als eine Matrix
    ctx.setTransform(
      k * cos,
      k * sin,
      -k * sin,
      k * cos,
      k * (cx - (cos * cx - sin * cy) - camera.x),
      k * (cy - (sin * cx + cos * cy) - camera.y),
    );

    if (Math.max(s.w, s.h) * camera.z < LOD_PX) {
      ctx.fillStyle = palette[s.fill === "none" ? s.stroke : s.fill];
      ctx.fillRect(s.x, s.y, Math.max(s.w, 1 / camera.z), Math.max(s.h, 1 / camera.z));
      return;
    }

    ctx.lineWidth = s.strokeWidth;
    ctx.strokeStyle = palette[s.stroke];
    if (s.type === "line") {
      const [a, b] = linePoints(s);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(s.x + a.x, s.y + a.y);
      ctx.lineTo(s.x + b.x, s.y + b.y);
      ctx.stroke();
      return;
    }
    ctx.beginPath();
    if (s.type === "rect") ctx.rect(s.x, s.y, s.w, s.h);
    else ctx.ellipse(cx, cy, s.w / 2, s.h / 2, 0, 0, Math.PI * 2);
    if (s.fill !== "none") {
      ctx.fillStyle = palette[s.fill];
      ctx.fill();
    }
    if (s.strokeWidth > 0) ctx.stroke();
  }

  private toScreen(camera: Camera, p: Vec): Vec {
    return { x: (p.x - camera.x) * camera.z, y: (p.y - camera.y) * camera.z };
  }

  private outline(s: Shape, camera: Camera): void {
    const ctx = this.ctx;
    ctx.beginPath();
    if (s.type === "line") {
      const [a, b] = lineWorldPoints(s).map((p) => this.toScreen(camera, p));
      if (a && b) {
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
      }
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

  private drawOverlay(camera: Camera, theme: CanvasTheme, o: Overlay): void {
    const ctx = this.ctx;
    ctx.lineCap = "butt";
    ctx.strokeStyle = theme.selection;
    ctx.lineWidth = 1.5;

    if (o.hover && !o.selected.some((s) => s.id === o.hover?.id)) this.outline(o.hover, camera);
    ctx.lineWidth = 1;
    if (o.selected.length > 1) for (const s of o.selected) this.outline(s, camera);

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
      if (o.handles) {
        ctx.fillStyle = theme.handle;
        const small = Math.min(f.w, f.h) * camera.z < HANDLE_SIZE * 4;
        for (const h of HANDLES) {
          if (small && h.length === 1) continue;
          this.handle(this.toScreen(camera, handlePosition(f, h)));
        }
        const top = this.toScreen(camera, handlePosition(f, "n"));
        const rot = this.toScreen(camera, rotateHandlePosition(f, ROTATE_HANDLE_OFFSET / camera.z));
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(rot.x, rot.y);
        ctx.stroke();
        this.handle(rot, true);
      }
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
  }
}
