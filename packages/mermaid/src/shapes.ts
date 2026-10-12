import type { ConnectorShape, NewShape, Shape } from "@wytboard/canvas";
import { layered } from "./layered.js";
import type { Diagram, Flowchart, NodeShape, Sequence } from "./types.js";

/** Textbreite in Welteinheiten; ohne Browser grob geschätzt (eher zu breit als zu schmal). */
export type Measure = (text: string, fontSize: number) => number;
const estimate: Measure = (text, fontSize) => text.length * fontSize * 0.6;

const FONT = 16;
const LINE = 1.3;
const FRAME_PAD = 32;

/** Formen mit lokalen IDs (m1, m2 …); Board.insertShapes vergibt beim Einfügen neue. */
class Builder {
  private n = 0;
  readonly shapes: Shape[] = [];

  add(props: NewShape): string {
    const id = `m${++this.n}`;
    this.shapes.push({ ...props, id, index: "a0" } as Shape);
    return id;
  }

  get(id: string): Shape {
    return this.shapes.find((s) => s.id === id)!;
  }
}

function textBox(text: string, measure: Measure, fontSize = FONT) {
  const lines = text.split("\n");
  return {
    w: Math.max(...lines.map((l) => measure(l, fontSize))),
    h: lines.length * fontSize * LINE,
  };
}

function nodeSize(text: string, shape: NodeShape, measure: Measure) {
  const t = textBox(text, measure);
  switch (shape) {
    case "ellipse":
      return { w: Math.max(110, t.w * 1.35 + 40), h: Math.max(56, t.h * 1.4 + 28) };
    case "diamond":
      return { w: Math.max(120, t.w * 2 + 40), h: Math.max(80, t.h * 2 + 36) };
    default:
      return { w: Math.max(110, t.w + 40), h: Math.max(52, t.h + 28) };
  }
}

const geo = (shape: NodeShape, text: string, x: number, y: number, w: number, h: number) =>
  ({
    type: shape,
    x,
    y,
    w,
    h,
    rotation: 0,
    fill: "fill",
    stroke: "stroke",
    strokeWidth: 2,
    text,
    fontSize: FONT,
  }) as const;

type End = ConnectorShape["start"];
const bound = (b: Builder, id: string): End => {
  const s = b.get(id);
  return { shapeId: id, ax: 0.5, ay: 0.5, float: true, x: s.x + s.w / 2, y: s.y + s.h / 2 };
};
const point = (x: number, y: number): End => ({ x, y });

function connector(
  start: End,
  end: End,
  opts: {
    label?: string;
    dash?: boolean;
    width?: number;
    startHead?: boolean;
    endHead?: boolean;
  },
): NewShape {
  return {
    type: "connector",
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    rotation: 0,
    start,
    end,
    stroke: "stroke",
    strokeWidth: opts.width ?? 2,
    startHead: opts.startHead ? "arrow" : "none",
    endHead: opts.endHead ? "arrow" : "none",
    ...(opts.label ? { label: opts.label } : {}),
    ...(opts.dash ? { dash: true } : {}),
  };
}

/** Diagramm → Formen, beginnend bei (0, 0). */
export function diagramToShapes(diagram: Diagram, measure: Measure = estimate): Shape[] {
  return diagram.type === "flowchart"
    ? flowchartShapes(diagram, measure)
    : sequenceShapes(diagram, measure);
}

function flowchartShapes(d: Flowchart, measure: Measure): Shape[] {
  const b = new Builder();
  const sizes = new Map(d.nodes.map((n) => [n.id, nodeSize(n.label, n.shape, measure)]));
  // Platz für Kantenbeschriftungen: Ebenenabstand wächst nicht, aber Knoten werden nicht zu eng
  const pos = layered(
    d.nodes.map((n) => ({ id: n.id, ...sizes.get(n.id)! })),
    d.edges,
    d.direction,
  );
  // Innerster Subgraph je Knoten (spätere Subgraphen liegen innen)
  const innermost = new Map<string, string>();
  for (const sg of d.subgraphs) for (const id of sg.nodes) innermost.set(id, sg.id);

  // Frames zuerst, damit Knoten auf sie verweisen können
  const frameIds = new Map<string, string>();
  for (const sg of d.subgraphs) {
    const boxes = sg.nodes.map((id) => ({ ...pos.get(id)!, ...sizes.get(id)! }));
    const minX = Math.min(...boxes.map((p) => p.x)) - FRAME_PAD;
    const minY = Math.min(...boxes.map((p) => p.y)) - FRAME_PAD;
    const maxX = Math.max(...boxes.map((p) => p.x + p.w)) + FRAME_PAD;
    const maxY = Math.max(...boxes.map((p) => p.y + p.h)) + FRAME_PAD;
    frameIds.set(
      sg.id,
      b.add({
        type: "frame",
        name: sg.title,
        x: minX,
        y: minY,
        w: maxX - minX,
        h: maxY - minY,
        rotation: 0,
      }),
    );
  }
  const ids = new Map<string, string>();
  for (const n of d.nodes) {
    const p = pos.get(n.id)!;
    const s = sizes.get(n.id)!;
    const frame = innermost.has(n.id) ? frameIds.get(innermost.get(n.id)!) : undefined;
    ids.set(
      n.id,
      b.add({
        ...geo(n.shape, n.label, p.x, p.y, s.w, s.h),
        ...(frame ? { parentId: frame } : {}),
      }),
    );
  }
  for (const e of d.edges) {
    if (e.from === e.to) continue; // Schleifen an einem Knoten lassen wir weg
    b.add(
      connector(bound(b, ids.get(e.from)!), bound(b, ids.get(e.to)!), {
        ...(e.label ? { label: e.label } : {}),
        dash: e.dash,
        width: e.thick ? 3.5 : 2,
        startHead: e.startHead,
        endHead: e.endHead,
      }),
    );
  }
  return b.shapes;
}

const BOX_H = 48;
const ROW = 56;
const MIN_COLUMN_GAP = 180;

function sequenceShapes(d: Sequence, measure: Measure): Shape[] {
  const b = new Builder();
  const index = new Map(d.participants.map((p, i) => [p.id, i]));
  const widths = d.participants.map((p) => Math.max(120, textBox(p.label, measure).w + 40));

  // Abstand der Lebenslinien: Platz für Beschriftungen zwischen Nachbarn
  const gaps = d.participants.map((_, i) =>
    i === 0 ? 0 : Math.max(MIN_COLUMN_GAP, (widths[i - 1]! + widths[i]!) / 2 + 40),
  );
  for (const it of d.items) {
    if (it.kind !== "message") continue;
    const a = index.get(it.from)!;
    const c = index.get(it.to)!;
    if (Math.abs(a - c) !== 1) continue;
    const right = Math.max(a, c);
    gaps[right] = Math.max(gaps[right]!, textBox(it.text, measure, 14).w + 60);
  }
  const centers: number[] = [];
  let x = widths[0]! / 2;
  d.participants.forEach((_, i) => {
    x += gaps[i]!;
    centers.push(x);
  });

  const boxes = d.participants.map((p, i) =>
    b.add(
      geo(
        p.actor ? "ellipse" : "rect",
        p.label,
        centers[i]! - widths[i]! / 2,
        0,
        widths[i]!,
        BOX_H,
      ),
    ),
  );

  // Zeilen: Nachrichten, Notizen und Blöcke von oben nach unten
  let y = BOX_H + 40;
  const blocks: {
    label: string;
    top: number;
    used: Set<number>;
    elses: { y: number; label: string }[];
  }[] = [];
  const later: NewShape[] = [];
  const use = (...cols: number[]) => {
    for (const blk of blocks) for (const c of cols) blk.used.add(c);
  };
  for (const it of d.items) {
    switch (it.kind) {
      case "message": {
        const a = index.get(it.from)!;
        const c = index.get(it.to)!;
        use(a, c);
        const opts = {
          ...(it.text ? { label: it.text } : {}),
          dash: it.dash,
          endHead: it.head !== "none",
        };
        if (a === c) {
          // Nachricht an sich selbst: kleine Schleife nach rechts
          const cx = centers[a]!;
          later.push(connector(point(cx, y), point(cx + 48, y), { ...opts, endHead: false }));
          later.push(connector(point(cx + 48, y), point(cx + 48, y + 24), { dash: it.dash }));
          later.push(
            connector(point(cx + 48, y + 24), point(cx, y + 24), {
              dash: it.dash,
              endHead: opts.endHead,
            }),
          );
          y += ROW + 24;
        } else {
          later.push(connector(point(centers[a]!, y), point(centers[c]!, y), opts));
          y += ROW;
        }
        break;
      }
      case "note": {
        const cols = it.over.map((id) => index.get(id)!);
        use(...cols);
        const t = textBox(it.text, measure, 14);
        const w = Math.max(120, t.w + 32);
        const h = t.h + 24;
        const lo = Math.min(...cols.map((c) => centers[c]!));
        const hi = Math.max(...cols.map((c) => centers[c]!));
        const nx =
          it.side === "left"
            ? lo - w - 12
            : it.side === "right"
              ? hi + 12
              : (lo + hi) / 2 - Math.max(w, hi - lo + 40) / 2;
        const nw = it.side === "over" ? Math.max(w, hi - lo + 40) : w;
        later.push({
          ...geo("rect", it.text, nx, y - 8, nw, h),
          fill: "yellow",
          strokeWidth: 0,
          fontSize: 14,
        });
        y += h + 16;
        break;
      }
      case "blockStart":
        blocks.push({
          label: it.label ? `${it.block}: ${it.label}` : it.block,
          top: y - 28,
          used: new Set(),
          elses: [],
        });
        y += 28;
        break;
      case "blockElse":
        blocks.at(-1)?.elses.push({ y: y - 10, label: it.label });
        y += 28;
        break;
      case "blockEnd": {
        const blk = blocks.pop();
        if (!blk) break;
        const cols = blk.used.size ? [...blk.used] : d.participants.map((_, i) => i);
        const left = Math.min(...cols.map((c) => centers[c]!)) - 70;
        const right = Math.max(...cols.map((c) => centers[c]!)) + 70;
        later.unshift({
          type: "frame",
          name: blk.label,
          x: left,
          y: blk.top,
          w: right - left,
          h: y - blk.top,
          rotation: 0,
        });
        for (const e of blk.elses)
          later.push(
            connector(point(left, e.y), point(right, e.y), {
              dash: true,
              width: 1,
              label: e.label,
            }),
          );
        y += 16;
        break;
      }
    }
  }
  const bottom = y + 16;
  // Lebenslinien hinter allem anderen
  boxes.forEach((id, i) =>
    b.add(
      connector(
        { shapeId: id, ax: 0.5, ay: 1, float: false, x: centers[i]!, y: BOX_H },
        point(centers[i]!, bottom),
        {
          dash: true,
          width: 1.5,
        },
      ),
    ),
  );
  for (const s of later) b.add(s);
  // Frames gehören in der Zeichenreihenfolge nach unten; insertShapes erledigt das.
  return b.shapes;
}
