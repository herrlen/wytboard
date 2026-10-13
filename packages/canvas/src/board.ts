import { TECH_LIMITS } from "@wytboard/shared";
import * as Y from "yjs";
import { z } from "zod";
import { boxCenter, boxContains, boxesIntersect, unionBoxes, type Box } from "./geometry/box.js";
import { connectorPoints, shapeBounds, shapeCenter } from "./geometry/shape.js";
import type { Vec } from "./geometry/vec.js";
import { translatePatch } from "./interaction/transform.js";
import {
  KANBAN_CARD_H,
  KANBAN_CARD_W,
  columnIndexAt,
  layoutKanban,
  type KanbanFrame,
} from "./kanban.js";
import {
  MIND_BRANCH_COLORS,
  MIND_NODE_FONT,
  MIND_ROOT_FONT,
  layoutMindmap,
  mindChildren,
  type MindNodeInfo,
} from "./mindmap.js";
import { keysBetween } from "./model/index-key.js";
import {
  isBound,
  isKanban,
  isMindNode,
  newShapeId,
  shapeSchema,
  type ConnectorEnd,
  type GeoShape,
  type MindSide,
  type NewShape,
  type Shape,
  type ShapePatch,
  type StickyColor,
  type StickyShape,
} from "./model/shape.js";
import { LOCAL_ORIGIN, ShapeStore } from "./model/store.js";

/** Versatz beim Duplizieren und wiederholten Einfügen (Weltpixel). */
export const PASTE_OFFSET = 20;
/** Abstand zwischen einem Sticky und seinem Nachbarn (Weltpixel). */
export const NEIGHBOR_GAP = 20;
/** So oft rückt ein Nachbar-Sticky weiter, wenn der Platz belegt ist. */
const NEIGHBOR_TRIES = 50;

export const NEIGHBOR_DIRECTIONS = ["up", "right", "down", "left"] as const;
export type NeighborDirection = (typeof NEIGHBOR_DIRECTIONS)[number];

const DIRECTION_STEP: Record<NeighborDirection, Vec> = {
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

/**
 * Position eines Nachbar-Stickys: direkt neben `from` in Richtung `dir`; liegt dort schon etwas
 * (`occupied`), rückt es Schritt für Schritt weiter.
 */
export function neighborPosition(
  from: { x: number; y: number; w: number; h: number },
  dir: NeighborDirection,
  occupied: (box: Box) => boolean,
): Vec {
  const step = DIRECTION_STEP[dir];
  const dx = (from.w + NEIGHBOR_GAP) * step.x;
  const dy = (from.h + NEIGHBOR_GAP) * step.y;
  let pos = { x: from.x + dx, y: from.y + dy };
  for (let i = 0; i < NEIGHBOR_TRIES; i++) {
    // Etwas Luft am Rand: Berührung an der Kante zählt nicht als belegt
    const box = {
      minX: pos.x + 1,
      minY: pos.y + 1,
      maxX: pos.x + from.w - 1,
      maxY: pos.y + from.h - 1,
    };
    if (!occupied(box)) break;
    pos = { x: pos.x + dx, y: pos.y + dy };
  }
  return pos;
}

const clipboardSchema = z.object({
  wytboard: z.literal(1),
  shapes: z.array(shapeSchema).min(1).max(TECH_LIMITS.clipboardMaxShapes),
});

/** Größe eines Mindmap-Knotens aus seinem Text – der Editor misst mit der echten Schrift. */
export type MindSizer = (s: Pick<GeoShape, "text" | "fontSize" | "w" | "h">) => {
  w: number;
  h: number;
};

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
  private mindSizer: MindSizer = (s) => ({ w: s.w, h: s.h });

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

  /**
   * Inhalt komplett ersetzen (Version wiederherstellen): Formen, die es im neuen Stand nicht
   * gibt, fallen weg, alle anderen werden gesetzt – ein Undo-Schritt, geht über den Sync an alle.
   */
  replaceAll(shapes: readonly Shape[]): void {
    const keep = new Set(shapes.map((s) => s.id));
    this.command(() => {
      for (const s of [...this.store.sorted()]) if (!keep.has(s.id)) this.store.delete(s.id);
      for (const s of shapes) this.store.put(s);
    });
    this.select(this.selection.filter((id) => keep.has(id)));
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

  /**
   * IDs plus Inhalte ausgewählter Frames und Teilbäume ausgewählter Mindmap-Knoten – beides
   * wandert beim Verschieben, Löschen und Kopieren immer mit.
   */
  withChildren(ids: readonly string[]): string[] {
    const out = new Set(ids);
    for (const id of ids) {
      const s = this.store.get(id);
      if (s?.type === "frame") {
        for (const child of this.store.childrenOf(id)) out.add(child.id);
      } else if (isMindNode(s)) {
        for (const d of this.mindDescendants(id)) out.add(d);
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

  /**
   * Legt neben einem Sticky ein weiteres in derselben Farbe und Größe an (eigener Undo-Schritt).
   * Gibt die neue ID zurück oder null, wenn `id` kein Sticky ist.
   */
  createNeighborSticky(id: string, dir: NeighborDirection, authorId?: string): string | null {
    const from = this.store.get(id);
    if (from?.type !== "sticky") return null;
    // Karte im Kanban: neue Karte direkt darunter in derselben Spalte
    const kanban = from.parentId ? this.store.get(from.parentId) : undefined;
    if (isKanban(kanban)) {
      const column =
        from.column ?? kanban.kanban.columns[columnIndexAt(kanban, from.x + from.w / 2)]!.id;
      return this.addKanbanCard(kanban.id, column, { authorId, color: from.color, y: from.y + 1 });
    }
    const pos = neighborPosition(from, dir, (box) =>
      this.store
        .search(box)
        .some((s) => s.type !== "frame" && s.type !== "connector" && s.type !== "draw"),
    );
    // createShape und reparent schreiben je eine Transaktion; beide landen zwischen den
    // mark()-Aufrufen in einem Undo-Schritt. reparent braucht die Form bereits im Store.
    this.mark();
    const created = this.createShape({
      type: "sticky",
      x: pos.x,
      y: pos.y,
      w: from.w,
      h: from.h,
      rotation: 0,
      color: from.color,
      text: "",
      ...(authorId ? { authorId } : {}),
      ...(from.showAuthor ? { showAuthor: true } : {}),
    });
    this.reparent([created]);
    this.mark();
    this.select([created]);
    return created;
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

  // ---- Mindmap -------------------------------------------------------------

  setMindSizer(sizer: MindSizer): void {
    this.mindSizer = sizer;
  }

  /** Wurzel des Mindmap-Baums, zu dem `id` gehört (fehlt der Elternknoten, ist es der Knoten selbst). */
  mindRoot(id: string): string | null {
    const start = this.store.get(id);
    if (!isMindNode(start)) return null;
    let current = start;
    const seen = new Set<string>();
    while (current.mind.parent && !seen.has(current.id)) {
      seen.add(current.id);
      const parent = this.store.get(current.mind.parent);
      if (!isMindNode(parent)) break;
      current = parent;
    }
    return current.id;
  }

  /** Alle Nachkommen eines Mindmap-Knotens. */
  mindDescendants(id: string): string[] {
    const kids = mindChildren(this.mindInfos());
    const out: string[] = [];
    const seen = new Set([id]);
    const stack = [id];
    while (stack.length) {
      for (const k of kids.get(stack.pop()!) ?? []) {
        if (seen.has(k.id)) continue;
        seen.add(k.id);
        out.push(k.id);
        stack.push(k.id);
      }
    }
    return out;
  }

  private mindInfos(
    exclude?: ReadonlySet<string>,
    override?: ReadonlyMap<string, Partial<GeoShape>>,
  ): MindNodeInfo[] {
    const infos: MindNodeInfo[] = [];
    for (const n of this.store.allMindNodes()) {
      if (exclude?.has(n.id)) continue;
      const o = { ...n, ...override?.get(n.id) };
      infos.push({
        id: n.id,
        x: o.x,
        y: o.y,
        w: o.w,
        h: o.h,
        parent: n.mind.parent,
        ...(n.mind.side ? { side: n.mind.side } : {}),
      });
    }
    return infos;
  }

  /**
   * Ordnet einen Mindmap-Baum neu an: Größen aus dem Text, Positionen aus dem Layout.
   * Ohne eigenen Undo-Schritt. `exclude` = gerade gelöschte Knoten, `override` = Werte, die im
   * Cache noch fehlen (z. B. Text in derselben Transaktion).
   */
  relayoutMind(
    rootId: string,
    opts: { exclude?: ReadonlySet<string>; override?: ReadonlyMap<string, Partial<GeoShape>> } = {},
  ): void {
    const sizes = new Map<string, { w: number; h: number }>();
    for (const n of this.store.allMindNodes()) {
      if (opts.exclude?.has(n.id)) continue;
      sizes.set(n.id, this.mindSizer({ ...n, ...opts.override?.get(n.id) }));
    }
    const infos = this.mindInfos(opts.exclude, opts.override).map((n) => ({
      ...n,
      ...sizes.get(n.id),
    }));
    const positions = layoutMindmap(rootId, infos);
    this.store.transact(() => {
      for (const [id, p] of positions) {
        const size = sizes.get(id);
        this.store.update(id, { x: p.x, y: p.y, ...size });
      }
    });
  }

  /** Neue Mindmap mit leerer Wurzel, mittig um `at` (eigener Undo-Schritt). */
  createMindRoot(at: Vec): string {
    const base = {
      type: "rect" as const,
      text: "",
      fontSize: MIND_ROOT_FONT,
      fill: "fill" as const,
      stroke: "stroke" as const,
      strokeWidth: 2,
      rotation: 0,
      mind: { parent: null },
    };
    const size = this.mindSizer({ ...base, w: 0, h: 0 });
    const w = Math.max(size.w, 140);
    this.mark();
    const id = this.createShape({ ...base, x: at.x - w / 2, y: at.y - size.h / 2, w, h: size.h });
    this.reparent([id]);
    this.mark();
    this.select([id]);
    return id;
  }

  /** Seite der Wurzel mit weniger Knoten (bei Gleichstand rechts). */
  private lighterSide(rootId: string): MindSide {
    let left = 0;
    let right = 0;
    for (const k of mindChildren(this.mindInfos()).get(rootId) ?? []) {
      const n = 1 + this.mindDescendants(k.id).length;
      if (k.side === "left") left += n;
      else right += n;
    }
    return left < right ? "left" : "right";
  }

  /**
   * Neuer Knoten an einem Mindmap-Knoten: `child` = Kind, `sibling` = Geschwister direkt darunter
   * (an der Wurzel: Kind). `side` erzwingt bei Hauptästen die Seite. Eigener Undo-Schritt;
   * gibt die neue ID zurück oder null, wenn `fromId` kein Mindmap-Knoten ist.
   */
  addMindNode(fromId: string, kind: "child" | "sibling", side?: MindSide): string | null {
    const from = this.store.get(fromId);
    if (!isMindNode(from)) return null;
    const rootId = this.mindRoot(fromId) ?? fromId;
    const parentId =
      kind === "child" || fromId === rootId || !from.mind.parent ? fromId : from.mind.parent;
    const parent = this.store.get(parentId);
    if (!isMindNode(parent)) return null;
    const siblings = mindChildren(this.mindInfos()).get(parentId) ?? [];
    const firstLevel = parentId === rootId;
    let mind: { parent: string; side?: MindSide } = { parent: parentId };
    let fill: GeoShape["fill"];
    if (firstLevel) {
      const s =
        side ??
        (kind === "sibling" && fromId !== rootId ? from.mind.side : undefined) ??
        this.lighterSide(rootId);
      mind = { parent: parentId, side: s };
      fill = MIND_BRANCH_COLORS[siblings.length % MIND_BRANCH_COLORS.length]!;
    } else {
      fill = parent.fill === "none" || parent.fill === "fill" ? "blue" : parent.fill;
    }
    // Startposition bestimmt nur die Reihenfolge unter den Geschwistern; das Layout setzt sie.
    const last = siblings[siblings.length - 1];
    const y =
      kind === "sibling" && fromId !== parentId ? from.y + 1 : last ? last.y + last.h : parent.y;
    const base = {
      type: "rect" as const,
      text: "",
      fontSize: MIND_NODE_FONT,
      fill,
      stroke: "stroke" as const,
      strokeWidth: 0,
      rotation: 0,
      mind,
    };
    const size = this.mindSizer({ ...base, w: 0, h: 0 });
    this.mark();
    const id = this.createShape({ ...base, x: parent.x + parent.w, y, ...size });
    this.relayoutMind(rootId);
    this.reparent([id]);
    this.mark();
    this.select([id]);
    return id;
  }

  // ---- Kanban --------------------------------------------------------------

  /** Neues Kanban-Board (Frame mit Spalten), mittig um `at`. Eigener Undo-Schritt. */
  createKanban(at: Vec, columns: readonly string[], name: string): string {
    const kanban = {
      columns: columns.map((n) => ({ id: newShapeId(), name: n })),
    };
    const size = layoutKanban({ x: 0, y: 0, kanban }, []);
    this.mark();
    const id = this.createShape({
      type: "frame",
      name,
      kanban,
      x: at.x - size.w / 2,
      y: at.y - size.h / 2,
      w: size.w,
      h: size.h,
      rotation: 0,
    });
    this.mark();
    this.select([id]);
    return id;
  }

  /** Karten eines Kanban-Boards (Stickies darin). */
  kanbanCards(kanbanId: string, exclude?: ReadonlySet<string>): StickyShape[] {
    return this.store
      .childrenOf(kanbanId)
      .filter((s): s is StickyShape => s.type === "sticky" && !exclude?.has(s.id));
  }

  /**
   * Karten neu stapeln und Größe anpassen (ohne eigenen Undo-Schritt). `override` liefert Werte,
   * die in derselben Transaktion geschrieben, im Cache aber noch nicht angekommen sind.
   */
  relayoutKanban(
    kanbanId: string,
    opts: {
      exclude?: ReadonlySet<string>;
      override?: ReadonlyMap<string, Partial<StickyShape>>;
      kanban?: KanbanFrame["kanban"];
    } = {},
  ): void {
    const k = this.store.get(kanbanId);
    if (!isKanban(k)) return;
    const frame = opts.kanban ? { ...k, kanban: opts.kanban } : k;
    const cards = this.kanbanCards(kanbanId, opts.exclude).map((c) => ({
      ...c,
      ...opts.override?.get(c.id),
    }));
    const layout = layoutKanban(frame, cards);
    this.store.transact(() => {
      this.store.update(kanbanId, { w: layout.w, h: layout.h });
      for (const [id, p] of layout.cards) this.store.update(id, p);
    });
  }

  /**
   * Neue Karte in einer Spalte, am Ende oder (mit `y`) an dieser Höhe einsortiert. Eigener
   * Undo-Schritt; die Karte wird ausgewählt.
   */
  addKanbanCard(
    kanbanId: string,
    column: string,
    opts: { authorId?: string | undefined; color?: StickyColor; y?: number } = {},
  ): string | null {
    const k = this.store.get(kanbanId);
    if (!isKanban(k) || !k.kanban.columns.some((c) => c.id === column)) return null;
    this.mark();
    const id = this.createShape({
      type: "sticky",
      x: k.x,
      y: opts.y ?? k.y + k.h + 1e5,
      w: KANBAN_CARD_W,
      h: KANBAN_CARD_H,
      rotation: 0,
      color: opts.color ?? "yellow",
      text: "",
      parentId: kanbanId,
      column,
      ...(opts.authorId ? { authorId: opts.authorId } : {}),
    });
    this.relayoutKanban(kanbanId);
    this.mark();
    this.select([id]);
    return id;
  }

  /** Spalte rechts anfügen. Eigener Undo-Schritt. */
  addKanbanColumn(kanbanId: string, name: string): string | null {
    const k = this.store.get(kanbanId);
    if (!isKanban(k) || k.kanban.columns.length >= TECH_LIMITS.kanbanMaxColumns) return null;
    const column = { id: newShapeId(), name };
    const kanban = { columns: [...k.kanban.columns, column] };
    this.command(() => {
      this.store.update(kanbanId, { kanban });
      this.relayoutKanban(kanbanId, { kanban });
    });
    return column.id;
  }

  /** Spalte entfernen; ihre Karten wandern ans Ende der Nachbarspalte. Eigener Undo-Schritt. */
  removeKanbanColumn(kanbanId: string, columnId: string): void {
    const k = this.store.get(kanbanId);
    if (!isKanban(k) || k.kanban.columns.length <= 1) return;
    const i = k.kanban.columns.findIndex((c) => c.id === columnId);
    if (i < 0) return;
    const columns = k.kanban.columns.filter((c) => c.id !== columnId);
    const target = columns[Math.max(0, i - 1)]!.id;
    const override = new Map<string, Partial<StickyShape>>();
    for (const c of this.kanbanCards(kanbanId)) {
      if ((c.column ?? "") === columnId) override.set(c.id, { column: target, y: c.y + k.h + 1e5 });
    }
    const kanban = { columns };
    this.command(() => {
      this.store.update(kanbanId, { kanban });
      for (const [id, p] of override) this.store.update(id, { column: p.column! });
      this.relayoutKanban(kanbanId, { kanban, override });
    });
  }

  /** Spalte umbenennen (ohne eigenen Undo-Schritt – läuft während der Texteingabe). */
  renameKanbanColumn(kanbanId: string, columnId: string, name: string): void {
    const k = this.store.get(kanbanId);
    if (!isKanban(k)) return;
    const columns = k.kanban.columns.map((c) => (c.id === columnId ? { ...c, name } : c));
    this.store.transact(() => this.store.update(kanbanId, { kanban: { columns } }));
  }

  /**
   * Nach dem Verschieben: Stickies in einem Kanban bekommen die Spalte unter ihrem Mittelpunkt,
   * herausgezogene verlieren sie; betroffene Boards werden neu gestapelt. Ohne eigenen Undo-Schritt.
   */
  settleKanbanCards(
    ids: readonly string[],
    previousParents: ReadonlyMap<string, string | undefined>,
  ) {
    const touched = new Set<string>();
    this.store.transact(() => {
      for (const id of ids) {
        const s = this.store.get(id);
        if (s?.type !== "sticky") continue;
        const before = previousParents.get(id);
        if (before && isKanban(this.store.get(before))) touched.add(before);
        const k = s.parentId ? this.store.get(s.parentId) : undefined;
        if (isKanban(k)) {
          const column = k.kanban.columns[columnIndexAt(k, s.x + s.w / 2)]!.id;
          if (s.column !== column) this.store.update(id, { column });
          touched.add(k.id);
        } else if (s.column) this.store.update(id, { column: null });
      }
    });
    for (const k of touched) this.relayoutKanban(k);
  }

  // ---- Clustern -------------------------------------------------------------

  /**
   * Ordnet Formen gruppenweise in neue, benannte Frames (Raster, höchstens drei Frames je Zeile),
   * beginnend an der linken oberen Ecke der bisherigen Formen bzw. rechts neben ihren Frames. Nur Formen außerhalb von
   * Kanban-Boards und Mindmaps werden bewegt. Ein Undo-Schritt; gibt die Frame-IDs zurück.
   */
  arrangeInFrames(groups: readonly { title: string; ids: readonly string[] }[]): string[] {
    const movable = (id: string): Shape | null => {
      const s = this.store.get(id);
      if (!s || s.type === "frame" || s.type === "connector" || isMindNode(s)) return null;
      const parent = s.parentId ? this.store.get(s.parentId) : undefined;
      return isKanban(parent) ? null : s;
    };
    const sets = groups
      .map((g) => ({
        title: g.title,
        shapes: g.ids.map(movable).filter((s): s is Shape => s !== null),
      }))
      .filter((g) => g.shapes.length > 0);
    if (sets.length === 0) return [];
    const all = sets.flatMap((g) => g.shapes);
    const GAP = 24;
    // Lagen die Formen in Frames, kommen die Gruppen rechts daneben (sonst lägen sie über den
    // alten Frames); freie Formen werden an ihrer Stelle geordnet.
    const parents = [...new Set(all.flatMap((s) => (s.parentId ? [s.parentId] : [])))].flatMap(
      (id) => {
        const f = this.store.get(id);
        return f?.type === "frame" ? [f] : [];
      },
    );
    const origin = parents.length
      ? {
          x: Math.max(...parents.map((f) => f.x + f.w)) + GAP * 4,
          y: Math.min(...parents.map((f) => f.y)),
        }
      : { x: Math.min(...all.map((s) => s.x)), y: Math.min(...all.map((s) => s.y)) };
    const PAD = 32;
    const FRAMES_PER_ROW = 3;
    // Größe je Frame: Raster der Formen (Zelle = größte Form der Gruppe)
    const layouts = sets.map((g) => {
      const cell = {
        w: Math.max(...g.shapes.map((s) => s.w)),
        h: Math.max(...g.shapes.map((s) => s.h)),
      };
      const cols = Math.min(4, Math.ceil(Math.sqrt(g.shapes.length)));
      const rows = Math.ceil(g.shapes.length / cols);
      return {
        ...g,
        cell,
        cols,
        w: PAD * 2 + cols * cell.w + (cols - 1) * GAP,
        h: PAD * 2 + rows * cell.h + (rows - 1) * GAP,
      };
    });
    const frameIds: string[] = [];
    this.mark();
    let y = origin.y;
    for (let row = 0; row < layouts.length; row += FRAMES_PER_ROW) {
      const line = layouts.slice(row, row + FRAMES_PER_ROW);
      let x = origin.x;
      for (const l of line) {
        const frame = this.createShape({
          type: "frame",
          name: l.title,
          x,
          y,
          w: l.w,
          h: l.h,
          rotation: 0,
        });
        frameIds.push(frame);
        this.store.transact(() =>
          l.shapes.forEach((s, i) => {
            const cx = x + PAD + (i % l.cols) * (l.cell.w + GAP);
            const cy = y + PAD + Math.floor(i / l.cols) * (l.cell.h + GAP);
            this.store.update(s.id, { ...translatePatch(s, cx - s.x, cy - s.y), parentId: frame });
          }),
        );
        x += l.w + GAP * 3;
      }
      y += Math.max(...line.map((l) => l.h)) + GAP * 3;
    }
    this.mark();
    return frameIds;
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
    const parents = new Map(ids.map((id) => [id, this.store.get(id)?.parentId]));
    // Zwei Transaktionen, ein Undo-Schritt: reparent braucht die neuen Positionen im Cache.
    this.mark();
    this.store.transact(() => {
      for (const id of all) {
        const s = this.store.get(id);
        if (s) this.store.update(id, translatePatch(s, dx, dy));
      }
    });
    this.reparent(ids);
    this.settleKanbanCards(ids, parents);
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
      // Verbleibende Mindmap-Bäume schließen die Lücke
      const roots = new Set<string>();
      for (const id of doomed) {
        const s = this.store.get(id);
        if (isMindNode(s) && s.mind.parent && !doomed.has(s.mind.parent)) {
          const root = this.mindRoot(s.mind.parent);
          if (root && !doomed.has(root)) roots.add(root);
        }
      }
      for (const root of roots) this.relayoutMind(root, { exclude: doomed });
      const kanbans = new Set<string>();
      for (const id of doomed) {
        const s = this.store.get(id);
        if (s?.type === "sticky" && s.parentId && !doomed.has(s.parentId)) kanbans.add(s.parentId);
      }
      for (const k of kanbans) this.relayoutKanban(k, { exclude: doomed });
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

  /**
   * Fügt fertige Formen (z. B. aus einer Vorlage) mit neuen IDs ein, um `offset` versetzt.
   * Verweise auf Frames und angedockte Konnektoren innerhalb der Formen bleiben erhalten.
   */
  insertShapes(shapes: readonly Shape[], offset: Vec = { x: 0, y: 0 }): string[] {
    if (shapes.length === 0) return [];
    return this.insertCopies(shapes, offset);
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
      if (isMindNode(moved)) {
        // Ohne mitkopierten Elternknoten wird der Knoten zur Wurzel einer eigenen Mindmap
        const parent = moved.mind.parent ? idMap.get(moved.mind.parent) : undefined;
        const mind = parent
          ? { parent, ...(moved.mind.side ? { side: moved.mind.side } : {}) }
          : { parent: null };
        return { ...moved, mind };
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
