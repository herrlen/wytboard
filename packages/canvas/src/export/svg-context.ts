import { pathData } from "../renderer/renderer.js";

/**
 * Canvas2D-Kontext, der statt zu zeichnen SVG schreibt (Sprint 5b, SVG-Export). Der Renderer
 * zeichnet unverändert hinein – so sieht der Export aus wie das Board, ohne jede Form doppelt
 * umzusetzen. Unterstützt genau die Befehle, die der Renderer benutzt; Pfade werden beim
 * Aufzeichnen in Ausgabekoordinaten umgerechnet (Drehung und Zoom stecken in der Matrix).
 */

type Matrix = [number, number, number, number, number, number];

interface State {
  m: Matrix;
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  globalAlpha: number;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  dash: number[];
}

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const KAPPA = 0.5522847498;

const r = (v: number) => (Math.abs(v) < 1e-9 ? "0" : String(Math.round(v * 100) / 100));

export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function multiply(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

export interface SvgContextOptions {
  /** Echter Canvas-Kontext nur zum Messen von Text */
  measure: CanvasRenderingContext2D;
  /** Bild → Data-URL (oder null, dann bleibt der Platzhalter) */
  imageHref: (image: CanvasImageSource) => string | null;
}

export class SvgContext {
  private state: State = {
    m: IDENTITY,
    fillStyle: "#000",
    strokeStyle: "#000",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    globalAlpha: 1,
    font: "10px sans-serif",
    textAlign: "start",
    textBaseline: "alphabetic",
    dash: [],
  };
  private readonly stack: State[] = [];
  private path: string[] = [];
  private readonly out: string[] = [];

  constructor(private readonly options: SvgContextOptions) {}

  // ---- Zustand ------------------------------------------------------------------

  get fillStyle() {
    return this.state.fillStyle;
  }
  set fillStyle(v: string) {
    this.state.fillStyle = v;
  }
  get strokeStyle() {
    return this.state.strokeStyle;
  }
  set strokeStyle(v: string) {
    this.state.strokeStyle = v;
  }
  get lineWidth() {
    return this.state.lineWidth;
  }
  set lineWidth(v: number) {
    this.state.lineWidth = v;
  }
  get lineCap() {
    return this.state.lineCap;
  }
  set lineCap(v: CanvasLineCap) {
    this.state.lineCap = v;
  }
  get lineJoin() {
    return this.state.lineJoin;
  }
  set lineJoin(v: CanvasLineJoin) {
    this.state.lineJoin = v;
  }
  get globalAlpha() {
    return this.state.globalAlpha;
  }
  set globalAlpha(v: number) {
    this.state.globalAlpha = v;
  }
  get font() {
    return this.state.font;
  }
  set font(v: string) {
    this.state.font = v;
  }
  get textAlign() {
    return this.state.textAlign;
  }
  set textAlign(v: CanvasTextAlign) {
    this.state.textAlign = v;
  }
  get textBaseline() {
    return this.state.textBaseline;
  }
  set textBaseline(v: CanvasTextBaseline) {
    this.state.textBaseline = v;
  }

  save(): void {
    this.stack.push({ ...this.state, dash: [...this.state.dash] });
  }

  restore(): void {
    const prev = this.stack.pop();
    if (prev) this.state = prev;
  }

  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.state.m = [a, b, c, d, e, f];
  }

  translate(x: number, y: number): void {
    this.state.m = multiply(this.state.m, [1, 0, 0, 1, x, y]);
  }

  setLineDash(segments: number[]): void {
    this.state.dash = [...segments];
  }

  measureText(text: string): TextMetrics {
    this.options.measure.font = this.state.font;
    return this.options.measure.measureText(text);
  }

  // ---- Pfade --------------------------------------------------------------------

  private pt(x: number, y: number): string {
    const m = this.state.m;
    return `${r(m[0] * x + m[2] * y + m[4])} ${r(m[1] * x + m[3] * y + m[5])}`;
  }

  /** Mittlerer Maßstab der aktuellen Matrix (für Linienbreiten) */
  private scale(): number {
    const m = this.state.m;
    return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  }

  beginPath(): void {
    this.path = [];
  }

  moveTo(x: number, y: number): void {
    this.path.push(`M${this.pt(x, y)}`);
  }

  lineTo(x: number, y: number): void {
    this.path.push(`L${this.pt(x, y)}`);
  }

  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void {
    this.path.push(`C${this.pt(c1x, c1y)} ${this.pt(c2x, c2y)} ${this.pt(x, y)}`);
  }

  quadraticCurveTo(cx: number, cy: number, x: number, y: number): void {
    this.path.push(`Q${this.pt(cx, cy)} ${this.pt(x, y)}`);
  }

  closePath(): void {
    this.path.push("Z");
  }

  rect(x: number, y: number, w: number, h: number): void {
    this.moveTo(x, y);
    this.lineTo(x + w, y);
    this.lineTo(x + w, y + h);
    this.lineTo(x, y + h);
    this.closePath();
  }

  roundRect(x: number, y: number, w: number, h: number, radius: number | number[] = 0): void {
    const rad = Math.min(Array.isArray(radius) ? (radius[0] ?? 0) : radius, w / 2, h / 2);
    if (rad <= 0) return this.rect(x, y, w, h);
    const k = rad * (1 - KAPPA);
    this.moveTo(x + rad, y);
    this.lineTo(x + w - rad, y);
    this.bezierCurveTo(x + w - k, y, x + w, y + k, x + w, y + rad);
    this.lineTo(x + w, y + h - rad);
    this.bezierCurveTo(x + w, y + h - k, x + w - k, y + h, x + w - rad, y + h);
    this.lineTo(x + rad, y + h);
    this.bezierCurveTo(x + k, y + h, x, y + h - k, x, y + h - rad);
    this.lineTo(x, y + rad);
    this.bezierCurveTo(x, y + k, x + k, y, x + rad, y);
    this.closePath();
  }

  ellipse(
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    _rotation = 0,
    start = 0,
    end = Math.PI * 2,
  ): void {
    // In Viertelbögen als Bezier-Kurven (bleibt unter Drehung und Zoom exakt genug)
    const steps = Math.max(1, Math.ceil(Math.abs(end - start) / (Math.PI / 2)));
    const delta = (end - start) / steps;
    const t = (4 / 3) * Math.tan(delta / 4);
    let a = start;
    const at = (angle: number) => [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)] as const;
    const [sx, sy] = at(a);
    if (this.path.length === 0 || this.path.at(-1) === "Z") this.moveTo(sx, sy);
    else this.lineTo(sx, sy);
    for (let i = 0; i < steps; i++) {
      const b = a + delta;
      const [x1, y1] = at(a);
      const [x2, y2] = at(b);
      this.bezierCurveTo(
        x1 - t * rx * Math.sin(a),
        y1 + t * ry * Math.cos(a),
        x2 + t * rx * Math.sin(b),
        y2 - t * ry * Math.cos(b),
        x2,
        y2,
      );
      a = b;
    }
    if (Math.abs(end - start) >= Math.PI * 2 - 1e-6) this.closePath();
  }

  arc(cx: number, cy: number, radius: number, start: number, end: number): void {
    this.ellipse(cx, cy, radius, radius, 0, start, end);
  }

  // ---- Ausgabe ------------------------------------------------------------------

  private opacity(): string {
    return this.state.globalAlpha < 1 ? ` opacity="${r(this.state.globalAlpha)}"` : "";
  }

  fill(path?: Path2D | CanvasFillRule): void {
    let d = this.path.join("");
    let transform = "";
    if (path && typeof path !== "string") {
      d = pathData.get(path) ?? "";
      const m = this.state.m;
      transform = ` transform="matrix(${m.map(r).join(" ")})"`;
    }
    if (!d) return;
    this.out.push(
      `<path d="${d}" fill="${escapeXml(this.state.fillStyle)}"${transform}${this.opacity()}/>`,
    );
  }

  stroke(): void {
    const d = this.path.join("");
    if (!d) return;
    const k = this.scale();
    const dash =
      this.state.dash.length > 0
        ? ` stroke-dasharray="${this.state.dash.map((v) => r(v * k)).join(" ")}"`
        : "";
    this.out.push(
      `<path d="${d}" fill="none" stroke="${escapeXml(this.state.strokeStyle)}" stroke-width="${r(this.state.lineWidth * k)}" stroke-linecap="${this.state.lineCap}" stroke-linejoin="${this.state.lineJoin}"${dash}${this.opacity()}/>`,
    );
  }

  fillRect(x: number, y: number, w: number, h: number): void {
    const saved = this.path;
    this.path = [];
    this.rect(x, y, w, h);
    this.fill();
    this.path = saved;
  }

  strokeRect(x: number, y: number, w: number, h: number): void {
    const saved = this.path;
    this.path = [];
    this.rect(x, y, w, h);
    this.stroke();
    this.path = saved;
  }

  fillText(text: string, x: number, y: number): void {
    if (!text) return;
    const anchor =
      this.state.textAlign === "center"
        ? "middle"
        : this.state.textAlign === "right" || this.state.textAlign === "end"
          ? "end"
          : "start";
    const baseline =
      this.state.textBaseline === "middle"
        ? "central"
        : this.state.textBaseline === "top" || this.state.textBaseline === "hanging"
          ? "hanging"
          : this.state.textBaseline === "bottom" || this.state.textBaseline === "ideographic"
            ? "text-after-edge"
            : "alphabetic";
    const m = this.state.m;
    this.out.push(
      `<text x="${r(x)}" y="${r(y)}" transform="matrix(${m.map(r).join(" ")})" style="font:${escapeXml(this.state.font)};white-space:pre" fill="${escapeXml(this.state.fillStyle)}" text-anchor="${anchor}" dominant-baseline="${baseline}"${this.opacity()}>${escapeXml(text)}</text>`,
    );
  }

  drawImage(image: CanvasImageSource, x: number, y: number, w: number, h: number): void {
    const href = this.options.imageHref(image);
    if (!href) return;
    const m = this.state.m;
    this.out.push(
      `<image href="${escapeXml(href)}" x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" preserveAspectRatio="none" transform="matrix(${m.map(r).join(" ")})"${this.opacity()}/>`,
    );
  }

  /** Fertiges SVG-Dokument */
  toSvg(width: number, height: number): string {
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${r(width)}" height="${r(height)}" viewBox="0 0 ${r(width)} ${r(height)}">\n${this.out.join("\n")}\n</svg>\n`;
  }
}
