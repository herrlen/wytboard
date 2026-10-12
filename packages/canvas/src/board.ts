import { TECH_LIMITS } from "@wytboard/shared";
import * as Y from "yjs";
import { z } from "zod";
import { boxCenter, boxesIntersect, unionBoxes, type Box } from "./geometry/box.js";
import { shapeBounds } from "./geometry/shape.js";
import type { Vec } from "./geometry/vec.js";
import { keysBetween } from "./model/index-key.js";
import { newShapeId, shapeSchema, type Shape } from "./model/shape.js";
import { LOCAL_ORIGIN, ShapeStore } from "./model/store.js";

/** Versatz beim Duplizieren und wiederholten Einfügen (Weltpixel). */
export const PASTE_OFFSET = 20;

const clipboardSchema = z.object({
  wytboard: z.literal(1),
  shapes: z.array(shapeSchema).min(1).max(TECH_LIMITS.clipboardMaxShapes),
});

export interface BoardState {
  selectedIds: readonly string[];
  canUndo: boolean;
  canRedo: boolean;
}

/**
 * Board ohne Darstellung: Formen, Auswahl, Undo/Redo und Befehle.
 * Kennt weder DOM noch Kamera – dadurch vollständig mit Vitest testbar.
 */
export class Board {
  readonly store: ShapeStore;
  private readonly history: Y.UndoManager;
  private selection: readonly string[] = [];
  private selectionAtMark: readonly string[] = [];
  private state: BoardState = { selectedIds: [], canUndo: false, canRedo: false };
  private readonly listeners = new Set<() => void>();
  private lastPaste: { text: string; count: number } | null = null;

  constructor(doc: Y.Doc) {
    this.store = new ShapeStore(doc);
    // captureTimeout = ∞: Änderungen verschmelzen, bis mark() einen neuen Schritt beginnt.
    this.history = new Y.UndoManager(this.store.ymap, {
      trackedOrigins: new Set([LOCAL_ORIGIN]),
      captureTimeout: Number.POSITIVE_INFINITY,
    });
    // Jeder Schritt merkt sich die Auswahl vor der Änderung und stellt sie beim Zurücknehmen her.
    this.history.on("stack-item-added", ({ stackItem }) => {
      stackItem.meta.set("selection", this.selectionAtMark);
    });
    this.history.on("stack-item-popped", ({ stackItem }) => {
      const ids = stackItem.meta.get("selection");
      if (Array.isArray(ids)) this.select(ids as string[]);
    });
    this.history.on("stack-item-added", () => this.emit());
    this.history.on("stack-item-popped", () => this.emit());
    this.history.on("stack-cleared", () => this.emit());
    this.store.subscribe((changed) => {
      if (this.selection.some((id) => changed.has(id) && !this.store.has(id))) {
        this.select(this.selection.filter((id) => this.store.has(id)));
      }
    });
  }

  destroy(): void {
    this.history.destroy();
    this.store.destroy();
    this.listeners.clear();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getState(): BoardState {
    return this.state;
  }

  private emit(): void {
    const next: BoardState = {
      selectedIds: this.selection,
      canUndo: this.history.canUndo(),
      canRedo: this.history.canRedo(),
    };
    const s = this.state;
    if (
      s.selectedIds === next.selectedIds &&
      s.canUndo === next.canUndo &&
      s.canRedo === next.canRedo
    ) {
      return;
    }
    this.state = next;
    for (const l of this.listeners) l();
  }

  // ---- Verlauf -------------------------------------------------------------

  /** Beginnt einen neuen Undo-Schritt. Vor jeder Geste und jedem Befehl aufrufen. */
  mark(): void {
    this.selectionAtMark = this.selection;
    this.history.stopCapturing();
  }

  undo(): void {
    this.mark();
    this.history.undo();
    this.mark();
  }

  redo(): void {
    this.mark();
    this.history.redo();
    this.mark();
  }

  /** Schreibt in einem eigenen Undo-Schritt. */
  private command(fn: () => void): void {
    this.mark();
    this.store.transact(fn);
    this.mark();
  }

  // ---- Auswahl -------------------------------------------------------------

  getSelection(): readonly string[] {
    return this.selection;
  }

  isSelected(id: string): boolean {
    return this.selection.includes(id);
  }

  selectedShapes(): Shape[] {
    const shapes: Shape[] = [];
    for (const id of this.selection) {
      const s = this.store.get(id);
      if (s) shapes.push(s);
    }
    return shapes;
  }

  select(ids: Iterable<string>): void {
    const next = [...new Set(ids)].filter((id) => this.store.has(id));
    const same =
      next.length === this.selection.length && next.every((id, i) => this.selection[i] === id);
    if (same) return;
    this.selection = next;
    this.emit();
  }

  toggle(id: string): void {
    this.select(
      this.isSelected(id) ? this.selection.filter((s) => s !== id) : [...this.selection, id],
    );
  }

  clearSelection(): void {
    this.select([]);
  }

  selectAll(): void {
    this.select(this.store.sorted().map((s) => s.id));
  }

  selectionBounds(): Box | null {
    return unionBoxes(this.selectedShapes().map(shapeBounds));
  }

  // ---- Befehle -------------------------------------------------------------

  /** Legt eine Form oben auf dem Stapel an (ohne eigenen Undo-Schritt – Teil einer Geste). */
  createShape(props: Omit<Shape, "id" | "index">): string {
    const id = newShapeId();
    const index = keysBetween(this.store.lastIndex(), null, 1)[0] ?? "a0";
    this.store.transact(() => this.store.put({ ...props, id, index }));
    return id;
  }

  /** Viele Formen auf einmal (Benchmark, Vorlagen). Ein Undo-Schritt. */
  createShapes(props: Omit<Shape, "id" | "index">[]): string[] {
    const keys = keysBetween(this.store.lastIndex(), null, props.length);
    const ids: string[] = [];
    this.command(() => {
      props.forEach((p, i) => {
        const id = newShapeId();
        ids.push(id);
        this.store.put({ ...p, id, index: keys[i] ?? "a0" });
      });
    });
    return ids;
  }

  translate(ids: readonly string[], dx: number, dy: number): void {
    if (ids.length === 0 || (dx === 0 && dy === 0)) return;
    this.command(() => {
      for (const id of ids) {
        const s = this.store.get(id);
        if (s) this.store.update(id, { x: s.x + dx, y: s.y + dy });
      }
    });
  }

  deleteSelected(): void {
    const ids = this.selection;
    if (ids.length === 0) return;
    this.command(() => ids.forEach((id) => this.store.delete(id)));
    this.clearSelection();
  }

  /** Auswahl als Text für die Zwischenablage. */
  copySelected(): string | null {
    const shapes = this.selectedShapes().sort(
      (a, b) => this.store.rankOf(a.id) - this.store.rankOf(b.id),
    );
    if (shapes.length === 0) return null;
    return JSON.stringify({ wytboard: 1, shapes });
  }

  /**
   * Fügt Formen aus der Zwischenablage ein und wählt sie aus. Wiederholtes Einfügen versetzt
   * jeweils um PASTE_OFFSET; liegt das Ergebnis außerhalb von `viewport`, landet es in dessen Mitte.
   */
  paste(text: string, viewport?: Box): boolean {
    let shapes: Shape[];
    try {
      const parsed = clipboardSchema.safeParse(JSON.parse(text));
      if (!parsed.success) return false;
      shapes = parsed.data.shapes;
    } catch {
      return false;
    }
    const count = this.lastPaste?.text === text ? this.lastPaste.count + 1 : 1;
    this.lastPaste = { text, count };
    let offset: Vec = { x: PASTE_OFFSET * count, y: PASTE_OFFSET * count };
    const bounds = unionBoxes(shapes.map(shapeBounds));
    if (viewport && bounds) {
      const moved = {
        minX: bounds.minX + offset.x,
        minY: bounds.minY + offset.y,
        maxX: bounds.maxX + offset.x,
        maxY: bounds.maxY + offset.y,
      };
      if (!boxesIntersect(moved, viewport)) {
        const from = boxCenter(bounds);
        const to = boxCenter(viewport);
        offset = { x: to.x - from.x, y: to.y - from.y };
      }
    }
    this.select(this.insertCopies(shapes, offset));
    return true;
  }

  duplicateSelected(): void {
    const text = this.copySelected();
    if (!text) return;
    const shapes = clipboardSchema.parse(JSON.parse(text)).shapes;
    this.select(this.insertCopies(shapes, { x: PASTE_OFFSET, y: PASTE_OFFSET }));
  }

  private insertCopies(shapes: readonly Shape[], offset: Vec): string[] {
    const keys = keysBetween(this.store.lastIndex(), null, shapes.length);
    const ids: string[] = [];
    this.command(() => {
      shapes.forEach((s, i) => {
        const id = newShapeId();
        ids.push(id);
        this.store.put({
          ...s,
          id,
          index: keys[i] ?? "a0",
          x: s.x + offset.x,
          y: s.y + offset.y,
        });
      });
    });
    return ids;
  }

  // ---- Ebenen --------------------------------------------------------------

  private selectedInOrder(): Shape[] {
    return this.selectedShapes().sort((a, b) => this.store.rankOf(a.id) - this.store.rankOf(b.id));
  }

  private reindex(shapes: readonly Shape[], keys: readonly string[]): void {
    this.command(() => {
      shapes.forEach((s, i) => {
        const index = keys[i];
        if (index) this.store.update(s.id, { index });
      });
    });
  }

  bringToFront(): void {
    const sel = this.selectedInOrder();
    if (sel.length === 0) return;
    this.reindex(sel, keysBetween(this.store.lastIndex(), null, sel.length));
  }

  sendToBack(): void {
    const sel = this.selectedInOrder();
    if (sel.length === 0) return;
    this.reindex(sel, keysBetween(null, this.store.firstIndex(), sel.length));
  }

  /** Eine Ebene nach oben: über die nächste nicht ausgewählte Form. */
  bringForward(): void {
    const sel = this.selectedInOrder();
    const last = sel[sel.length - 1];
    if (!last) return;
    const order = this.store.sorted();
    const ids = new Set(this.selection);
    let t = this.store.rankOf(last.id) + 1;
    while (t < order.length && ids.has(order[t]?.id ?? "")) t++;
    const target = order[t];
    if (!target) return;
    const above = order[t + 1];
    if (above && above.index <= target.index) return this.bringToFront();
    this.reindex(sel, keysBetween(target.index, above?.index ?? null, sel.length));
  }

  /** Eine Ebene nach unten: unter die nächste nicht ausgewählte Form. */
  sendBackward(): void {
    const sel = this.selectedInOrder();
    const first = sel[0];
    if (!first) return;
    const order = this.store.sorted();
    const ids = new Set(this.selection);
    let t = this.store.rankOf(first.id) - 1;
    while (t >= 0 && ids.has(order[t]?.id ?? "")) t--;
    const target = order[t];
    if (!target) return;
    const below = order[t - 1];
    if (below && below.index >= target.index) return this.sendToBack();
    this.reindex(sel, keysBetween(below?.index ?? null, target.index, sel.length));
  }
}
