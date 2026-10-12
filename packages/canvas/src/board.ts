import { TECH_LIMITS } from "@wytboard/shared";
import * as Y from "yjs";
import { z } from "zod";
import { boxCenter, boxContains, boxesIntersect, unionBoxes, type Box } from "./geometry/box.js";
import { connectorPoints, shapeBounds, shapeCenter } from "./geometry/shape.js";
import type { Vec } from "./geometry/vec.js";
import { translatePatch } from "./interaction/transform.js";
import { keysBetween } from "./model/index-key.js";
import {
  isBound,
  newShapeId,
  shapeSchema,
  type ConnectorEnd,
  type NewShape,
  type Shape,
  type ShapePatch,
} from "./model/shape.js";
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
  command(fn: () => void): void {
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
    return unionBoxes(this.selectedShapes().map((s) => shapeBounds(s, this.store.lookup)));
  }

  /** IDs plus Inhalte ausgewählter Frames – Frames nehmen ihren Inhalt immer mit. */
  withChildren(ids: readonly string[]): string[] {
    const out = new Set(ids);
    for (const id of ids) {
      if (this.store.get(id)?.type === "frame") {
        for (const child of this.store.childrenOf(id)) out.add(child.id);
      }
    }
    return [...out];
  }

  // ---- Anlegen -------------------------------------------------------------

  /**
   * Legt eine Form an (ohne eigenen Undo-Schritt – Teil einer Geste). Frames kommen nach unten,
   * alles andere nach oben.
   */
  createShape(props: NewShape): string {
    const id = newShapeId();
    const [index] =
      props.type === "frame"
        ? keysBetween(null, this.store.firstIndex(), 1)
        : keysBetween(this.store.lastIndex(), null, 1);
    this.store.transact(() => this.store.put({ ...props, id, index: index ?? "a0" } as Shape));
    return id;
  }

  /** Viele Formen auf einmal (Benchmark, Vorlagen). Ein Undo-Schritt. */
  createShapes(props: NewShape[]): string[] {
    const keys = keysBetween(this.store.lastIndex(), null, props.length);
    const ids: string[] = [];
    this.command(() => {
      props.forEach((p, i) => {
        const id = newShapeId();
        ids.push(id);
        this.store.put({ ...p, id, index: keys[i] ?? "a0" } as Shape);
      });
    });
    return ids;
  }

  /** Ändert Formen in einem eigenen Undo-Schritt (Farben, Pfeilspitzen …). */
  updateShapes(
    ids: readonly string[],
    patch: ShapePatch | ((s: Shape) => ShapePatch | null),
  ): void {
    if (ids.length === 0) return;
    this.command(() => {
      for (const id of ids) {
        const s = this.store.get(id);
        if (!s) continue;
        const p = typeof patch === "function" ? patch(s) : patch;
        if (p) this.store.update(id, p);
      }
    });
  }

  // ---- Frames --------------------------------------------------------------

  /**
   * Ordnet Formen dem obersten Frame zu, in dem ihr Mittelpunkt liegt (oder keinem).
   * Ohne eigenen Undo-Schritt – wird am Ende einer Geste aufgerufen.
   */
  reparent(ids: readonly string[]): void {
    this.store.transact(() => {
      for (const id of ids) {
        const s = this.store.get(id);
        if (!s || s.type === "frame" || s.type === "connector") continue;
        const frame = this.store.frameAt(shapeCenter(s));
        const parentId = frame?.id ?? null;
        if ((s.parentId ?? null) !== parentId) this.store.update(id, { parentId });
      }
    });
  }

  /** Nimmt alle Formen, die vollständig im Frame liegen, in ihn auf (neuer oder vergrößerter Frame). */
  adoptInto(frameId: string): void {
    const frame = this.store.get(frameId);
    if (frame?.type !== "frame") return;
    const box = { minX: frame.x, minY: frame.y, maxX: frame.x + frame.w, maxY: frame.y + frame.h };
    const inside = this.store
      .search(box)
      .filter(
        (s) =>
          s.type !== "frame" &&
          s.type !== "connector" &&
          boxContains(box, shapeBounds(s, this.store.lookup)),
      );
    this.store.transact(() => {
      for (const s of inside)
        if (s.parentId !== frameId) this.store.update(s.id, { parentId: frameId });
    });
  }

  // ---- Befehle -------------------------------------------------------------

  /** Verschiebt Formen (Frames samt Inhalt) in einem Undo-Schritt. */
  translate(ids: readonly string[], dx: number, dy: number): void {
    if (ids.length === 0 || (dx === 0 && dy === 0)) return;
    const all = this.withChildren(ids);
    // Zwei Transaktionen, ein Undo-Schritt: reparent braucht die neuen Positionen im Cache.
    this.mark();
    this.store.transact(() => {
      for (const id of all) {
        const s = this.store.get(id);
        if (s) this.store.update(id, translatePatch(s, dx, dy));
      }
    });
    this.reparent(ids);
    this.mark();
  }

  /** Konnektor-Ende, das an `targetId` hängt, an seiner aktuellen Position lösen. */
  private detachedEnd(end: ConnectorEnd, at: Vec): ConnectorEnd {
    return isBound(end) ? { x: at.x, y: at.y } : end;
  }

  /** Löscht Formen; Frames samt Inhalt. Konnektoren an gelöschten Formen bleiben frei stehen. */
  deleteShapes(ids: readonly string[]): void {
    const doomed = new Set(this.withChildren(ids));
    if (doomed.size === 0) return;
    this.command(() => {
      for (const id of doomed) {
        for (const cid of this.store.connectorsOf(id)) {
          const c = this.store.get(cid);
          if (!c || c.type !== "connector" || doomed.has(cid)) continue;
          const [a, b] = connectorPoints(c, this.store.lookup);
          const patch: ShapePatch = {};
          if (isBound(c.start) && doomed.has(c.start.shapeId))
            patch.start = this.detachedEnd(c.start, a);
          if (isBound(c.end) && doomed.has(c.end.shapeId)) patch.end = this.detachedEnd(c.end, b);
          this.store.update(cid, patch);
        }
      }
      for (const id of doomed) this.store.delete(id);
    });
  }

  deleteSelected(): void {
    const ids = this.selection;
    if (ids.length === 0) return;
    this.deleteShapes(ids);
    this.clearSelection();
  }

  /**
   * Auswahl als Text für die Zwischenablage. Frames nehmen ihren Inhalt mit; Konnektor-Enden an
   * Formen außerhalb der Auswahl werden zu freien Punkten.
   */
  copySelected(): string | null {
    const ids = new Set(this.withChildren(this.selection));
    const shapes = [...ids]
      .map((id) => this.store.get(id))
      .filter((s): s is Shape => s !== undefined)
      .sort((a, b) => this.store.rankOf(a.id) - this.store.rankOf(b.id))
      .map((s): Shape => {
        if (s.type !== "connector") return s;
        const [a, b] = connectorPoints(s, this.store.lookup);
        const keep = (end: ConnectorEnd, p: Vec) =>
          isBound(end) && !ids.has(end.shapeId) ? { x: p.x, y: p.y } : end;
        return { ...s, start: keep(s.start, a), end: keep(s.end, b) };
      });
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
    const local = new Map(shapes.map((s) => [s.id, s]));
    const bounds = unionBoxes(shapes.map((s) => shapeBounds(s, (id) => local.get(id))));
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

  /** Kopien mit neuen IDs; Verweise (Frame, Konnektoren) innerhalb der Kopie werden umgeschrieben. */
  private insertCopies(shapes: readonly Shape[], offset: Vec): string[] {
    const idMap = new Map(shapes.map((s) => [s.id, newShapeId()]));
    const frames = shapes.filter((s) => s.type === "frame");
    const others = shapes.filter((s) => s.type !== "frame");
    const frameKeys = keysBetween(null, this.store.firstIndex(), frames.length);
    const keys = keysBetween(this.store.lastIndex(), null, others.length);
    const remapEnd = (end: ConnectorEnd): ConnectorEnd => {
      if (!isBound(end)) return { x: end.x + offset.x, y: end.y + offset.y };
      const id = idMap.get(end.shapeId);
      return id ? { ...end, shapeId: id } : { x: end.x + offset.x, y: end.y + offset.y };
    };
    const copy = (s: Shape, index: string): Shape => {
      const id = idMap.get(s.id)!;
      const parentId = s.parentId ? idMap.get(s.parentId) : undefined;
      const moved = { ...s, id, index, x: s.x + offset.x, y: s.y + offset.y, parentId };
      if (moved.type === "connector") {
        return { ...moved, start: remapEnd(moved.start), end: remapEnd(moved.end) };
      }
      return moved;
    };
    this.command(() => {
      frames.forEach((s, i) => this.store.put(copy(s, frameKeys[i] ?? "a0")));
      others.forEach((s, i) => this.store.put(copy(s, keys[i] ?? "a0")));
    });
    // Nur die obersten Formen auswählen – Inhalte von Frames kommen ohnehin mit.
    return shapes.filter((s) => !s.parentId || !idMap.has(s.parentId)).map((s) => idMap.get(s.id)!);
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
