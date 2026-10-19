import {
  Board,
  STICKY_COLORS,
  framesInReadingOrder,
  isBound,
  isKanban,
  isMindNode,
  shapesFromState,
  type ConnectorShape,
  type FrameShape,
  type Shape,
  type StickyColor,
} from "@wytboard/canvas";
import { Draft, GAP, INSET, STICKY, type MindTree } from "@wytboard/templates";
import * as Y from "yjs";

/*
 * Board-Inhalte für den MCP-Server (ADR-008): lesen, gliedern, neue Formen bauen und einfügen.
 * Läuft nur auf dem Server, nutzt aber die Engine – deshalb liegt es hier (CLAUDE.md, Regel 4).
 * Geschrieben wird immer in ein Y.Doc, das mit dem Sync-Server verbunden ist; die Engine selbst
 * bleibt unverändert.
 */

export { STICKY_COLORS, type Shape, type StickyColor, type MindTree };

/** Abstand neuer Inhalte rechts neben dem vorhandenen Board (Weltpixel) */
const PLACE_GAP = 160;
/** Stickies je Zeile, wenn sie frei aufs Board kommen */
const FREE_COLUMNS = 5;
/** Zeichen eines Textes in Übersichten und Verbindungen */
const SNIPPET = 80;

/** Geprüfte Formen eines Dokuments in Zeichenreihenfolge. */
export function docShapes(doc: Y.Doc): Shape[] {
  return shapesFromState(Y.encodeStateAsUpdate(doc));
}

/** Geprüfte Formen eines gespeicherten Stands (leer bei kaputtem oder leerem Stand). */
export function stateShapes(state: Uint8Array | null): Shape[] {
  if (!state || state.byteLength === 0) return [];
  try {
    return shapesFromState(state);
  } catch {
    return [];
  }
}

/** Stickies bekommen die Person, für die Claude handelt, als Autor (nur die Kennung). */
export function withAuthor(shapes: readonly Shape[], authorId: string): Shape[] {
  return shapes.map((s) => (s.type === "sticky" ? { ...s, authorId } : s));
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Umriss mehrerer Formen (ohne Pfeile, die keinen eigenen Rahmen haben); null ohne Formen. */
export function boundsOf(shapes: readonly Shape[]): Bounds | null {
  const boxes = shapes.filter((s) => s.type !== "connector");
  if (boxes.length === 0) return null;
  return {
    minX: Math.min(...boxes.map((s) => s.x)),
    minY: Math.min(...boxes.map((s) => s.y)),
    maxX: Math.max(...boxes.map((s) => s.x + s.w)),
    maxY: Math.max(...boxes.map((s) => s.y + s.h)),
  };
}

/** Text einer Form für Übersichten, Suche und Pfeil-Enden („“ ohne Text). */
export function shapeText(s: Shape): string {
  switch (s.type) {
    case "sticky":
    case "text":
    case "rect":
    case "ellipse":
    case "diamond":
      return s.text;
    case "frame":
      return s.name;
    case "connector":
      return s.label ?? "";
    default:
      return "";
  }
}

const oneLine = (text: string, max = SNIPPET) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

// ---- Neue Inhalte bauen -------------------------------------------------------------------

export interface StickyInput {
  text: string;
  color?: StickyColor;
}

/** Stickies im Raster (lokale IDs, Ursprung 0/0). */
export function draftStickies(items: readonly StickyInput[], columns = FREE_COLUMNS): Shape[] {
  const d = new Draft();
  items.forEach((item, i) =>
    d.sticky(
      (i % columns) * (STICKY + GAP),
      Math.floor(i / columns) * (STICKY + GAP),
      item.text,
      item.color ?? "yellow",
    ),
  );
  return d.build();
}

/** Benannter Frame, optional mit Stickies darin; Größe passt sich an, wenn nicht angegeben. */
export function draftFrame(
  name: string,
  items: readonly StickyInput[],
  size?: { w?: number; h?: number },
): Shape[] {
  const cols = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(items.length || 1))));
  const rows = Math.max(1, Math.ceil(items.length / cols));
  const w = size?.w ?? INSET * 2 + cols * STICKY + (cols - 1) * GAP;
  const h = size?.h ?? INSET * 2 + rows * STICKY + (rows - 1) * GAP;
  const d = new Draft();
  const area = { x: 0, y: 0, w, h };
  d.frame(area, name);
  const inner = Math.max(1, Math.floor((w - INSET * 2 + GAP) / (STICKY + GAP)));
  items.forEach((item, i) =>
    d.sticky(
      INSET + (i % inner) * (STICKY + GAP),
      INSET + Math.floor(i / inner) * (STICKY + GAP),
      item.text,
      item.color ?? "yellow",
    ),
  );
  return d.build();
}

/** Mindmap mit Auto-Layout (echte Mindmap-Knoten, wie die Vorlage und die KI). */
export function draftMindmap(root: string, branches: readonly MindTree[]): Shape[] {
  const d = new Draft();
  d.mindmap({ x: 0, y: 0 }, root, branches);
  return d.build();
}

/** Knoten einer Mindmap (ohne Wurzel) und ihre Tiefe – für die Grenzen aus limits.ts. */
export function mindmapSize(branches: readonly MindTree[]): { nodes: number; depth: number } {
  let nodes = 0;
  let depth = 0;
  const walk = (list: readonly MindTree[], level: number) => {
    for (const n of list) {
      nodes++;
      depth = Math.max(depth, level);
      walk(n.children ?? [], level + 1);
    }
  };
  walk(branches, 1);
  return { nodes, depth };
}

// ---- Einfügen -----------------------------------------------------------------------------

/**
 * Versatz für neue Formen: an `at` (linke obere Ecke), sonst rechts neben dem vorhandenen
 * Inhalt, auf einem leeren Board bei 0/0.
 */
export function placementOffset(
  existing: readonly Shape[],
  drafted: readonly Shape[],
  at?: { x: number; y: number },
): { x: number; y: number } {
  const own = boundsOf(drafted) ?? { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  if (at) return { x: at.x - own.minX, y: at.y - own.minY };
  const board = boundsOf(existing);
  if (!board) return { x: -own.minX, y: -own.minY };
  return { x: board.maxX + PLACE_GAP - own.minX, y: board.minY - own.minY };
}

/**
 * Fertige Formen ins Dokument einfügen (neue IDs, Ebenen oben bzw. Frames unten) – ein einziger
 * Yjs-Schritt. Liefert die neuen IDs in der Reihenfolge der Entwürfe.
 */
export function insertDrafted(
  doc: Y.Doc,
  drafted: readonly Shape[],
  offset: { x: number; y: number },
): string[] {
  const board = new Board(doc);
  try {
    let ids: string[] = [];
    board.store.transact(() => {
      ids = board.insertShapes(drafted, offset);
    });
    return ids;
  } finally {
    board.destroy();
  }
}

/**
 * Stickies in einen vorhandenen Frame: im Raster unter dem, was schon darin liegt. Reicht die
 * Höhe nicht, wächst der Frame nach unten. Liefert null, wenn es den Frame nicht gibt.
 */
export function insertStickiesIntoFrame(
  doc: Y.Doc,
  frameId: string,
  items: readonly StickyInput[],
  authorId?: string,
): string[] | null {
  const board = new Board(doc);
  try {
    const frame = board.store.get(frameId);
    if (!frame || frame.type !== "frame" || isKanban(frame)) return null;
    const children = board.store.sorted().filter((s) => s.parentId === frame.id);
    const top =
      children.length > 0 ? Math.max(...children.map((c) => c.y + c.h)) + GAP : frame.y + INSET;
    const cols = Math.max(1, Math.floor((frame.w - INSET * 2 + GAP) / (STICKY + GAP)));
    const plain = draftStickies(items, cols);
    const drafted = authorId ? withAuthor(plain, authorId) : plain;
    const offset = { x: frame.x + INSET, y: top };
    let ids: string[] = [];
    board.store.transact(() => {
      ids = board.insertShapes(drafted, offset);
    });
    // Zweiter Schritt: Der Store kennt die neuen Formen erst nach dem ersten (zusammen ein Update)
    const bottom = Math.max(...drafted.map((d) => d.y + d.h)) + offset.y;
    board.store.transact(() => {
      for (const id of ids) board.store.update(id, { parentId: frame.id });
      if (bottom + INSET > frame.y + frame.h) {
        board.store.update(frame.id, { h: bottom + INSET - frame.y });
      }
    });
    return ids;
  } finally {
    board.destroy();
  }
}

/** Gibt es diese Formen (noch) im Dokument? – zum Abgleich nach dem Schreiben. */
export function hasShapes(doc: Y.Doc, ids: readonly string[]): boolean {
  const map = doc.getMap("shapes");
  return ids.every((id) => map.has(id));
}

// ---- Lesen und gliedern -------------------------------------------------------------------

export interface OutlineItem {
  id: string;
  type: Shape["type"];
  text: string;
  color?: string;
}

export interface MindOutline {
  id: string;
  text: string;
  children: MindOutline[];
}

export interface FrameOutline {
  id: string;
  name: string;
  items: OutlineItem[];
  kanban?: { name: string; cards: string[] }[];
}

export interface BoardOutline {
  counts: Partial<Record<Shape["type"], number>>;
  frames: FrameOutline[];
  /** Inhalte außerhalb von Frames */
  free: OutlineItem[];
  mindmaps: MindOutline[];
  connectors: { from: string; to: string; label?: string }[];
}

function item(s: Shape): OutlineItem | null {
  if (s.type === "connector" || s.type === "frame") return null;
  if (s.type === "image") return { id: s.id, type: s.type, text: "[Bild]" };
  if (s.type === "draw") return null;
  const text = shapeText(s).trim();
  if (!text) return null;
  const color = s.type === "sticky" ? s.color : undefined;
  return { id: s.id, type: s.type, text, ...(color ? { color } : {}) };
}

/** Lesereihenfolge: oben nach unten, links nach rechts. */
const reading = (a: Shape, b: Shape) => a.y - b.y || a.x - b.x || (a.id < b.id ? -1 : 1);

/** Äste einer Mindmap: erst die rechte Seite, dann die linke, je von oben nach unten. */
const mindOrder = (a: Shape, b: Shape) => {
  const side = (s: Shape) => (isMindNode(s) && s.mind.side === "left" ? 1 : 0);
  return side(a) - side(b) || reading(a, b);
};

/**
 * Gliederung eines Boards ohne KI: Frames (Kanban mit Spalten), Mindmaps als Bäume, freie
 * Inhalte, Pfeile mit den Texten ihrer Enden. Grundlage für summarize_board.
 */
export function outlineBoard(shapes: readonly Shape[]): BoardOutline {
  const counts: BoardOutline["counts"] = {};
  for (const s of shapes) counts[s.type] = (counts[s.type] ?? 0) + 1;
  const byId = new Map(shapes.map((s) => [s.id, s]));

  // Mindmaps: Bäume ab jeder Wurzel
  const mindKids = new Map<string, Shape[]>();
  const roots: Shape[] = [];
  for (const s of shapes) {
    if (!isMindNode(s)) continue;
    if (s.mind.parent && byId.has(s.mind.parent)) {
      const list = mindKids.get(s.mind.parent) ?? [];
      list.push(s);
      mindKids.set(s.mind.parent, list);
    } else roots.push(s);
  }
  const tree = (s: Shape, depth: number): MindOutline => ({
    id: s.id,
    text: shapeText(s).trim(),
    children:
      depth > 20 ? [] : (mindKids.get(s.id) ?? []).sort(mindOrder).map((c) => tree(c, depth + 1)),
  });
  const mindmaps = roots.sort(reading).map((r) => tree(r, 0));

  const frames = framesInReadingOrder(shapes.filter((s): s is FrameShape => s.type === "frame"));
  const frameIds = new Set(frames.map((f) => f.id));
  const inFrame = new Map<string, Shape[]>();
  const free: OutlineItem[] = [];
  for (const s of [...shapes].sort(reading)) {
    if (isMindNode(s)) continue;
    if (s.parentId && frameIds.has(s.parentId)) {
      const list = inFrame.get(s.parentId) ?? [];
      list.push(s);
      inFrame.set(s.parentId, list);
      continue;
    }
    const entry = item(s);
    if (entry) free.push(entry);
  }

  const frameOutlines: FrameOutline[] = frames.map((f) => {
    const children = inFrame.get(f.id) ?? [];
    if (isKanban(f)) {
      return {
        id: f.id,
        name: f.name,
        items: [],
        kanban: f.kanban.columns.map((col) => ({
          name: col.name,
          cards: children
            .filter((c) => c.type === "sticky" && c.column === col.id)
            .map((c) => shapeText(c).trim())
            .filter(Boolean),
        })),
      };
    }
    return {
      id: f.id,
      name: f.name,
      items: children.map(item).filter((x): x is OutlineItem => x !== null),
    };
  });

  const endText = (end: ConnectorShape["start"]) => {
    const target = isBound(end) ? byId.get(end.shapeId) : undefined;
    return target ? oneLine(shapeText(target)) || `[${target.type}]` : "";
  };
  const connectors = shapes
    .filter((s) => s.type === "connector")
    .map((c) => ({
      from: endText(c.start),
      to: endText(c.end),
      ...(c.label ? { label: oneLine(c.label) } : {}),
    }))
    .filter((c) => c.from || c.to);

  return { counts, frames: frameOutlines, free, mindmaps, connectors };
}

/** Kompakte Liste einzelner Formen für get_board (Koordinaten gerundet). */
export function shapeList(shapes: readonly Shape[], max: number) {
  return shapes.slice(0, max).map((s) => {
    const text = shapeText(s);
    return {
      id: s.id,
      type: s.type,
      x: Math.round(s.x),
      y: Math.round(s.y),
      w: Math.round(s.w),
      h: Math.round(s.h),
      ...(text ? { text: text.length > 500 ? `${text.slice(0, 499)}…` : text } : {}),
      ...(s.type === "sticky" ? { color: s.color } : {}),
      ...(s.parentId ? { frame_id: s.parentId } : {}),
      ...(isMindNode(s) ? { mindmap_parent: s.mind.parent } : {}),
      ...(s.type === "frame" && s.kanban
        ? { kanban_columns: s.kanban.columns.map((c) => c.name) }
        : {}),
    };
  });
}

/** Texte eines gespeicherten Stands für die Suche (Frames, Stickies, Texte, Formen, Pfeile). */
export function searchableTexts(state: Uint8Array): { id: string; type: string; text: string }[] {
  try {
    return shapesFromState(state)
      .map((s) => ({ id: s.id, type: s.type, text: shapeText(s) }))
      .filter((t) => t.text.trim() !== "");
  } catch {
    return [];
  }
}

/** Ausschnitt um den ersten Treffer (ohne Groß-/Kleinschreibung). */
export function snippetAround(text: string, query: string, radius = 60): string | null {
  const flat = text.replace(/\s+/g, " ");
  const at = flat.toLowerCase().indexOf(query.toLowerCase());
  if (at < 0) return null;
  const start = Math.max(0, at - radius);
  const end = Math.min(flat.length, at + query.length + radius);
  return `${start > 0 ? "…" : ""}${flat.slice(start, end).trim()}${end < flat.length ? "…" : ""}`;
}
