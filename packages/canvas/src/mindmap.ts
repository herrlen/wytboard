import { curveBetween, shapeCenter, type LinePath } from "./geometry/shape.js";
import type { Vec } from "./geometry/vec.js";
import type { GeoShape, MindSide, StickyColor } from "./model/shape.js";
import { LINE_HEIGHT, SHAPE_TEXT_PADDING, layoutText, type Measure } from "./renderer/text.js";

/** Waagerechter Abstand zwischen Ebenen und senkrechter Abstand zwischen Geschwistern. */
export const MIND_LEVEL_GAP = 64;
export const MIND_SIBLING_GAP = 14;
/** Farben der Hauptäste (in dieser Reihenfolge vergeben). */
export const MIND_BRANCH_COLORS: readonly StickyColor[] = [
  "blue",
  "green",
  "orange",
  "pink",
  "violet",
  "yellow",
];
export const MIND_ROOT_FONT = 20;
export const MIND_NODE_FONT = 16;
/** Breiteste Textzeile eines Knotens, bevor umbrochen wird (Welteinheiten). */
const MIND_MAX_TEXT = 260;
const MIND_MIN_WIDTH = 64;
const MIND_PAD_Y = 10;

/** Was das Layout von einem Knoten braucht. */
export interface MindNodeInfo {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  parent: string | null;
  side?: MindSide;
}

/** Größe eines Knotens aus seinem Text (Breite folgt dem Inhalt bis MIND_MAX_TEXT). */
export function mindNodeSize(
  s: Pick<GeoShape, "text" | "fontSize">,
  measure: Measure,
): {
  w: number;
  h: number;
} {
  const layout = layoutText(s.text || " ", MIND_MAX_TEXT, s.fontSize, measure);
  const textH = Math.max(layout.height, s.fontSize * LINE_HEIGHT);
  return {
    w: Math.max(MIND_MIN_WIDTH, Math.ceil(layout.width) + SHAPE_TEXT_PADDING * 2 + 8),
    h: Math.ceil(textH) + MIND_PAD_Y * 2,
  };
}

/** Kinder je Elternknoten, von oben nach unten (nach Mittelpunkt, dann ID). */
export function mindChildren(nodes: readonly MindNodeInfo[]): Map<string, MindNodeInfo[]> {
  const kids = new Map<string, MindNodeInfo[]>();
  for (const n of nodes) {
    if (!n.parent) continue;
    let list = kids.get(n.parent);
    if (!list) kids.set(n.parent, (list = []));
    list.push(n);
  }
  for (const list of kids.values()) {
    list.sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2) || (a.id < b.id ? -1 : 1));
  }
  return kids;
}

/**
 * Baum-Layout: Die Wurzel bleibt stehen, Hauptäste liegen rechts (oder links bei `side: "left"`),
 * jede Ebene in eigener Spalte, Teilbäume senkrecht nach ihrer Höhe gestapelt und um ihren
 * Elternknoten zentriert. Gibt die neue linke obere Ecke je Knoten zurück.
 */
export function layoutMindmap(rootId: string, nodes: readonly MindNodeInfo[]): Map<string, Vec> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const root = byId.get(rootId);
  const out = new Map<string, Vec>();
  if (!root) return out;
  const kids = mindChildren(nodes);
  const heights = new Map<string, number>();
  const seen = new Set<string>();

  const height = (n: MindNodeInfo): number => {
    const cached = heights.get(n.id);
    if (cached !== undefined) return cached;
    if (seen.has(n.id)) return n.h; // Zyklus – sollte nicht vorkommen
    seen.add(n.id);
    const list = kids.get(n.id) ?? [];
    const sum = list.reduce((acc, k) => acc + height(k), 0) + MIND_SIBLING_GAP * (list.length - 1);
    const h = Math.max(n.h, list.length ? sum : 0);
    heights.set(n.id, h);
    return h;
  };

  const placeChildren = (n: MindNodeInfo, at: Vec, list: MindNodeInfo[], side: MindSide) => {
    if (list.length === 0) return;
    const total =
      list.reduce((acc, k) => acc + height(k), 0) + MIND_SIBLING_GAP * (list.length - 1);
    let top = at.y + n.h / 2 - total / 2;
    for (const k of list) {
      if (out.has(k.id)) continue;
      const band = height(k);
      const x = side === "right" ? at.x + n.w + MIND_LEVEL_GAP : at.x - MIND_LEVEL_GAP - k.w;
      const pos = { x, y: top + (band - k.h) / 2 };
      out.set(k.id, pos);
      placeChildren(k, pos, kids.get(k.id) ?? [], side);
      top += band + MIND_SIBLING_GAP;
    }
  };

  const at = { x: root.x, y: root.y };
  out.set(root.id, at);
  const first = kids.get(root.id) ?? [];
  placeChildren(
    root,
    at,
    first.filter((k) => k.side !== "left"),
    "right",
  );
  placeChildren(
    root,
    at,
    first.filter((k) => k.side === "left"),
    "left",
  );
  return out;
}

/** Ast von einem Elternknoten zu seinem Kind: weiche Kurve von Seite zu Seite. */
export function mindEdge(
  parent: Pick<GeoShape, "x" | "y" | "w" | "h">,
  child: Pick<GeoShape, "x" | "y" | "w" | "h">,
): LinePath {
  const pc = shapeCenter(parent);
  const cc = shapeCenter(child);
  const right = cc.x >= pc.x;
  const a = { x: right ? parent.x + parent.w : parent.x, y: pc.y };
  const b = { x: right ? child.x : child.x + child.w, y: cc.y };
  const dir = right ? 1 : -1;
  return curveBetween(a, { x: dir, y: 0 }, b, { x: -dir, y: 0 });
}
