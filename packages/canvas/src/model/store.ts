import RBush from "rbush";
import * as Y from "yjs";
import type { Box } from "../geometry/box.js";
import { hitTestShape, shapeBounds } from "../geometry/shape.js";
import type { Vec } from "../geometry/vec.js";
import { compareIndex } from "./index-key.js";
import { shapeSchema, type Shape } from "./shape.js";

/** Herkunft lokaler Änderungen. Nur diese landen im Undo-Verlauf. */
export const LOCAL_ORIGIN = { source: "wytboard-local" } as const;

/** Name der Y.Map mit allen Formen im Board-Dokument. */
export const SHAPES_KEY = "shapes";

type ShapeMap = Y.Map<unknown>;
type IndexItem = Box & { id: string };

export type StoreListener = (changedIds: ReadonlySet<string>) => void;

function readShape(id: string, ymap: ShapeMap, validate: boolean): Shape | null {
  const raw = { ...ymap.toJSON(), id };
  if (!validate) return raw as Shape;
  const parsed = shapeSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/**
 * Formen eines Boards. Quelle der Wahrheit ist das Y.Doc; hier liegen ein schreibgeschützter
 * Cache als einfache Objekte, der räumliche Index (rbush) und die Zeichenreihenfolge.
 * Fremde Änderungen (später: Sync) werden mit Zod geprüft, ungültige Formen ignoriert.
 */
export class ShapeStore {
  readonly doc: Y.Doc;
  readonly ymap: Y.Map<ShapeMap>;
  private readonly shapes = new Map<string, Shape>();
  private readonly items = new Map<string, IndexItem>();
  private readonly tree = new RBush<IndexItem>();
  private ordered: Shape[] | null = null;
  private readonly rank = new Map<string, number>();
  private readonly listeners = new Set<StoreListener>();

  constructor(doc: Y.Doc) {
    this.doc = doc;
    this.ymap = doc.getMap<ShapeMap>(SHAPES_KEY);
    const items: IndexItem[] = [];
    this.ymap.forEach((ym, id) => {
      const shape = readShape(id, ym, true);
      if (!shape) return;
      this.shapes.set(id, shape);
      const item = { ...shapeBounds(shape), id };
      this.items.set(id, item);
      items.push(item);
    });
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
    if (changed.size > 0) for (const l of this.listeners) l(changed);
  };

  private refresh(id: string, validate: boolean): void {
    const prev = this.shapes.get(id);
    const ym = this.ymap.get(id);
    const next = ym ? readShape(id, ym, validate) : null;
    const oldItem = this.items.get(id);
    if (oldItem) {
      this.tree.remove(oldItem);
      this.items.delete(id);
    }
    if (!next) {
      if (prev) {
        this.shapes.delete(id);
        this.ordered = null;
      }
      return;
    }
    this.shapes.set(id, next);
    const item = { ...shapeBounds(next), id };
    this.items.set(id, item);
    this.tree.insert(item);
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

  /** Oberste Form unter dem Weltpunkt `p`. */
  hitTest(p: Vec, tolerance: number): Shape | null {
    const hits = this.search({
      minX: p.x - tolerance,
      minY: p.y - tolerance,
      maxX: p.x + tolerance,
      maxY: p.y + tolerance,
    });
    for (let i = hits.length - 1; i >= 0; i--) {
      const s = hits[i];
      if (s && hitTestShape(s, p, tolerance)) return s;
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

  update(id: string, patch: Partial<Omit<Shape, "id" | "type">>): void {
    const ym = this.ymap.get(id);
    const current = this.shapes.get(id);
    if (!ym || !current) return;
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      const prev = current[key as keyof Shape];
      if (prev === value) continue;
      if (Array.isArray(value) && JSON.stringify(prev) === JSON.stringify(value)) continue;
      ym.set(key, value);
    }
  }

  delete(id: string): void {
    this.ymap.delete(id);
  }
}
