import RBush from "rbush";
import * as Y from "yjs";
import type { Box } from "../geometry/box.js";
import { hitTestShape, shapeBounds, type Lookup } from "../geometry/shape.js";
import type { Vec } from "../geometry/vec.js";
import { compareIndex } from "./index-key.js";
import {
  isBound,
  isMindNode,
  shapeSchema,
  type FrameShape,
  type GeoShape,
  type MindLink,
  type Shape,
  type ShapePatch,
} from "./shape.js";

/** Herkunft lokaler Änderungen. Nur diese landen im Undo-Verlauf. */
export const LOCAL_ORIGIN = { source: "wytboard-local" } as const;

/** Name der Y.Map mit allen Formen im Board-Dokument. */
export const SHAPES_KEY = "shapes";

/** Klicktoleranz in Bildschirmpixeln */
export const HIT_TOLERANCE_PX = 4;
/** Höhe der Titelzeile über einem Frame in Bildschirmpixeln */
export const FRAME_TITLE_PX = 22;

type ShapeMap = Y.Map<unknown>;
type IndexItem = Box & { id: string };

export type StoreListener = (changedIds: ReadonlySet<string>) => void;

function readShape(id: string, ymap: ShapeMap, validate: boolean): Shape | null {
  const raw = { ...ymap.toJSON(), id };
  if (!validate) return raw as Shape;
  const parsed = shapeSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function targetsOf(s: Shape): string[] {
  if (s.type !== "connector") return [];
  const ids: string[] = [];
  if (isBound(s.start)) ids.push(s.start.shapeId);
  if (isBound(s.end)) ids.push(s.end.shapeId);
  return ids;
}

/**
 * Formen eines Boards. Quelle der Wahrheit ist das Y.Doc; hier liegen ein schreibgeschützter
 * Cache als einfache Objekte, der räumliche Index (rbush) und die Zeichenreihenfolge.
 * Fremde Änderungen (Laden, später Sync) werden mit Zod geprüft, ungültige Formen ignoriert.
 * Konnektoren hängen von ihren Zielformen ab: Ändert sich eine Form, wird der Index ihrer
 * Konnektoren mit aktualisiert.
 */
export class ShapeStore {
  readonly doc: Y.Doc;
  readonly ymap: Y.Map<ShapeMap>;
  readonly lookup: Lookup = (id) => this.shapes.get(id);
  private readonly shapes = new Map<string, Shape>();
  private readonly items = new Map<string, IndexItem>();
  private readonly tree = new RBush<IndexItem>();
  private readonly dependents = new Map<string, Set<string>>();
  private readonly frames = new Set<string>();
  private readonly minds = new Set<string>();
  private ordered: Shape[] | null = null;
  private readonly rank = new Map<string, number>();
  private readonly listeners = new Set<StoreListener>();

  constructor(doc: Y.Doc) {
    this.doc = doc;
    this.ymap = doc.getMap<ShapeMap>(SHAPES_KEY);
    this.ymap.forEach((ym, id) => {
      const shape = readShape(id, ym, true);
      if (shape) this.remember(shape);
    });
    // Erst alle Formen, dann der Index – Konnektoren brauchen ihre Ziele für die Bounds.
    const items: IndexItem[] = [];
    for (const s of this.shapes.values()) {
      const item = { ...shapeBounds(s, this.lookup), id: s.id };
      this.items.set(s.id, item);
      items.push(item);
    }
    this.tree.load(items);
    this.ymap.observeDeep(this.onChange);
  }

  destroy(): void {
    this.ymap.unobserveDeep(this.onChange);
    this.listeners.clear();
  }

  subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private readonly onChange = (events: Y.YEvent<Y.AbstractType<unknown>>[], tx: Y.Transaction) => {
    const changed = new Set<string>();
    for (const e of events) {
      if (e.target === this.ymap) for (const key of e.keys.keys()) changed.add(key);
      else if (typeof e.path[0] === "string") changed.add(e.path[0]);
    }
    const validate = tx.origin !== LOCAL_ORIGIN;
    for (const id of changed) this.refresh(id, validate);
    // Konnektoren an geänderten Formen wandern mit: nur ihr Index ändert sich. Auch geänderte
    // Konnektoren neu indexieren – ihre Ziele waren beim ersten Durchlauf evtl. noch alt.
    for (const id of changed) for (const dep of this.dependents.get(id) ?? []) this.reindex(dep);
    if (changed.size > 0) for (const l of this.listeners) l(changed);
  };

  private remember(s: Shape): void {
    this.shapes.set(s.id, s);
    if (s.type === "frame") this.frames.add(s.id);
    if (isMindNode(s)) this.minds.add(s.id);
    for (const t of targetsOf(s)) {
      let set = this.dependents.get(t);
      if (!set) this.dependents.set(t, (set = new Set()));
      set.add(s.id);
    }
  }

  private forget(s: Shape): void {
    this.shapes.delete(s.id);
    this.frames.delete(s.id);
    this.minds.delete(s.id);
    for (const t of targetsOf(s)) this.dependents.get(t)?.delete(s.id);
  }

  private reindex(id: string): void {
    const s = this.shapes.get(id);
    const old = this.items.get(id);
    if (old) this.tree.remove(old);
    if (!s) {
      this.items.delete(id);
      return;
    }
    const item = { ...shapeBounds(s, this.lookup), id };
    this.items.set(id, item);
    this.tree.insert(item);
  }

  private refresh(id: string, validate: boolean): void {
    const prev = this.shapes.get(id);
    const ym = this.ymap.get(id);
    const next = ym ? readShape(id, ym, validate) : null;
    if (prev) this.forget(prev);
    if (!next) {
      this.reindex(id);
      if (prev) this.ordered = null;
      return;
    }
    this.remember(next);
    this.reindex(id);
    if (!prev || prev.index !== next.index) {
      this.ordered = null;
    } else if (this.ordered) {
      // Reihenfolge bleibt gleich – nur das Objekt an seiner Stelle ersetzen
      const rank = this.rank.get(id);
      if (rank !== undefined) this.ordered[rank] = next;
    }
  }

  // ---- Lesen -------------------------------------------------------------

  get size(): number {
    return this.shapes.size;
  }

  get(id: string): Shape | undefined {
    return this.shapes.get(id);
  }

  has(id: string): boolean {
    return this.shapes.has(id);
  }

  bounds(id: string): Box | undefined {
    return this.items.get(id);
  }

  /** Konnektoren, die an der Form hängen. */
  connectorsOf(id: string): string[] {
    return [...(this.dependents.get(id) ?? [])];
  }

  /** Formen in einem Frame. */
  childrenOf(frameId: string): Shape[] {
    return this.sorted().filter((s) => s.parentId === frameId);
  }

  allFrames(): FrameShape[] {
    const frames: FrameShape[] = [];
    for (const id of this.frames) {
      const f = this.shapes.get(id);
      if (f?.type === "frame") frames.push(f);
    }
    return frames.sort(compareIndex);
  }

  /** Alle Mindmap-Knoten (Wurzeln und Äste). */
  allMindNodes(): (GeoShape & { mind: MindLink })[] {
    const nodes: (GeoShape & { mind: MindLink })[] = [];
    for (const id of this.minds) {
      const s = this.shapes.get(id);
      if (isMindNode(s)) nodes.push(s);
    }
    return nodes;
  }

  /** Alle Formen in Zeichenreihenfolge (unten → oben). */
  sorted(): readonly Shape[] {
    if (!this.ordered) {
      this.ordered = [...this.shapes.values()].sort(compareIndex);
      this.rank.clear();
      this.ordered.forEach((s, i) => this.rank.set(s.id, i));
    }
    return this.ordered;
  }

  rankOf(id: string): number {
    this.sorted();
    return this.rank.get(id) ?? -1;
  }

  firstIndex(): string | null {
    return this.sorted()[0]?.index ?? null;
  }

  lastIndex(): string | null {
    const all = this.sorted();
    return all[all.length - 1]?.index ?? null;
  }

  /** Formen, deren Rahmen `box` schneidet – in Zeichenreihenfolge. */
  search(box: Box): Shape[] {
    this.sorted();
    const found: Shape[] = [];
    for (const item of this.tree.search(box)) {
      const s = this.shapes.get(item.id);
      if (s) found.push(s);
    }
    return found.sort((a, b) => (this.rank.get(a.id) ?? 0) - (this.rank.get(b.id) ?? 0));
  }

  /**
   * Oberste Form unter dem Weltpunkt `p` bei Zoom `zoom`. Frames liegen immer unten und werden
   * nur am Rand oder an ihrer Titelzeile getroffen.
   */
  hitTest(p: Vec, zoom: number, filter?: (s: Shape) => boolean): Shape | null {
    const tolerance = HIT_TOLERANCE_PX / zoom;
    const hits = this.search({
      minX: p.x - tolerance,
      minY: p.y - tolerance,
      maxX: p.x + tolerance,
      maxY: p.y + tolerance,
    });
    for (let i = hits.length - 1; i >= 0; i--) {
      const s = hits[i];
      if (!s || s.type === "frame" || (filter && !filter(s))) continue;
      if (hitTestShape(s, p, tolerance, this.lookup)) return s;
    }
    const title = FRAME_TITLE_PX / zoom;
    const frames = this.allFrames();
    for (let i = frames.length - 1; i >= 0; i--) {
      const f = frames[i]!;
      if (filter && !filter(f)) continue;
      const onTitle = p.x >= f.x && p.x <= f.x + f.w && p.y >= f.y - title && p.y < f.y;
      if (onTitle || hitTestShape(f, p, tolerance, this.lookup)) return f;
    }
    return null;
  }

  /** Oberster Frame, der den Punkt enthält (für die Zuordnung von Formen). */
  frameAt(p: Vec, exclude?: ReadonlySet<string>): FrameShape | null {
    const frames = this.allFrames();
    for (let i = frames.length - 1; i >= 0; i--) {
      const f = frames[i]!;
      if (exclude?.has(f.id)) continue;
      if (p.x >= f.x && p.x <= f.x + f.w && p.y >= f.y && p.y <= f.y + f.h) return f;
    }
    return null;
  }

  // ---- Schreiben (nur innerhalb von transact) ------------------------------

  transact(fn: () => void): void {
    this.doc.transact(fn, LOCAL_ORIGIN);
  }

  put(shape: Shape): void {
    const ym = new Y.Map<unknown>();
    for (const [key, value] of Object.entries(shape)) {
      if (key !== "id" && value !== undefined) ym.set(key, value);
    }
    this.ymap.set(shape.id, ym);
  }

  update(id: string, patch: ShapePatch): void {
    const ym = this.ymap.get(id);
    const current = this.shapes.get(id) as Record<string, unknown> | undefined;
    if (!ym || !current) return;
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      if (value === null) {
        if (key in current) ym.delete(key);
        continue;
      }
      const prev = current[key];
      if (prev === value) continue;
      if (typeof value === "object" && JSON.stringify(prev) === JSON.stringify(value)) continue;
      ym.set(key, value);
    }
  }

  delete(id: string): void {
    this.ymap.delete(id);
  }
}
