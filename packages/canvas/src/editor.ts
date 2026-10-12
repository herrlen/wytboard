import type * as Y from "yjs";
import { Board, type BoardState } from "./board.js";
import {
  clampZoom,
  fitBox,
  panBy,
  screenToWorld,
  viewportBox,
  worldToScreen,
  zoomAt,
  type Camera,
} from "./camera.js";
import { boxFromCorners, boxContains, unionBoxes, type Box } from "./geometry/box.js";
import { lineWorldPoints, shapeBounds } from "./geometry/shape.js";
import { dist, type Vec } from "./geometry/vec.js";
import { snapBox, type Guide } from "./interaction/snap.js";
import {
  HANDLES,
  frameOf,
  handlePosition,
  lineFromPoints,
  moveLineEnd,
  outlineBox,
  resizeGroup,
  resizeSingle,
  rotateHandlePosition,
  rotateShapes,
  type Frame,
  type Handle,
} from "./interaction/transform.js";
import { defaultStyle, type Shape, type ShapeType } from "./model/shape.js";
import {
  GRID_SIZE,
  HANDLE_SIZE,
  ROTATE_HANDLE_OFFSET,
  Renderer,
  type Overlay,
} from "./renderer/renderer.js";
import type { CanvasTheme } from "./theme.js";

export const TOOLS = ["select", "hand", "rect", "ellipse", "line"] as const;
export type ToolId = (typeof TOOLS)[number];

export interface EditorState extends BoardState {
  tool: ToolId;
  zoom: number;
  readonly: boolean;
  gridSnap: boolean;
}

export interface EditorOptions {
  canvas: HTMLCanvasElement;
  doc: Y.Doc;
  theme: CanvasTheme;
  readonly?: boolean;
}

/** Klicktoleranz und Schwellen in Bildschirmpixeln */
const HIT_TOLERANCE = 4;
const DRAG_THRESHOLD = 3;
const SNAP_THRESHOLD = 6;
const HANDLE_HIT = HANDLE_SIZE;
/** Standardgröße einer Form, die per Klick (ohne Ziehen) entsteht */
const DEFAULT_SIZE = 100;
const ZOOM_STEP = 1.25;

type Interaction =
  | { kind: "pan"; last: Vec; pointerId: number }
  | { kind: "create"; id: string; type: ShapeType; origin: Vec; screenOrigin: Vec }
  | {
      kind: "move";
      screenOrigin: Vec;
      origin: Vec;
      started: boolean;
      starts: Shape[];
      startBox: Box;
      candidates: Box[];
      selectOnlyOnClick: string | null;
    }
  | { kind: "resize"; handle: Handle; frame: Frame; starts: Shape[] }
  | { kind: "rotate"; center: Vec; startAngle: number; starts: Shape[] }
  | { kind: "line-end"; end: 0 | 1; start: Shape }
  | { kind: "marquee"; origin: Vec; current: Vec; base: readonly string[] };

type HandleHit =
  { kind: "resize"; handle: Handle } | { kind: "rotate" } | { kind: "line-end"; end: 0 | 1 };

const RESIZE_CURSORS: Record<Handle, string> = {
  nw: "nwse-resize",
  se: "nwse-resize",
  ne: "nesw-resize",
  sw: "nesw-resize",
  n: "ns-resize",
  s: "ns-resize",
  e: "ew-resize",
  w: "ew-resize",
};

/**
 * Editor: verbindet Board (Daten), Kamera, Renderer und Eingabe für ein <canvas>.
 * Kennt kein React und keine API – Daten, Rechte und Theme kommen von außen (ADR-001).
 */
export class Editor {
  readonly board: Board;
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: Renderer;
  private theme: CanvasTheme;
  private camera: Camera = { x: 0, y: 0, z: 1 };
  private width = 0;
  private height = 0;
  private tool: ToolId = "select";
  private readonly: boolean;
  private gridSnap = false;
  private interaction: Interaction | null = null;
  private hoverId: string | null = null;
  private guides: Guide[] = [];
  private spacePan = false;
  private readonly touches = new Map<number, Vec>();
  private pinch: { distance: number; mid: Vec; camera: Camera } | null = null;
  private frame = 0;
  private initialized = false;
  private state: EditorState;
  private readonly listeners = new Set<() => void>();
  private readonly cleanup: (() => void)[] = [];
  /** Wird nach jedem gezeichneten Frame aufgerufen (Messung, Tests) */
  onFrame: ((info: { drawn: number; ms: number }) => void) | null = null;

  constructor(options: EditorOptions) {
    this.canvas = options.canvas;
    this.theme = options.theme;
    this.readonly = options.readonly ?? false;
    this.board = new Board(options.doc);
    this.renderer = new Renderer(this.canvas);
    this.state = this.computeState();

    this.cleanup.push(this.board.store.subscribe(() => this.requestRender()));
    this.cleanup.push(
      this.board.subscribe(() => {
        this.requestRender();
        this.emit();
      }),
    );
    this.listen(this.canvas, "pointerdown", this.onPointerDown);
    this.listen(this.canvas, "pointermove", this.onPointerMove);
    this.listen(this.canvas, "pointerup", this.onPointerUp);
    this.listen(this.canvas, "pointercancel", this.onPointerUp);
    this.listen(this.canvas, "pointerleave", this.onPointerLeave);
    this.listen(this.canvas, "wheel", this.onWheel, { passive: false });
    this.listen(this.canvas, "contextmenu", (e: Event) => e.preventDefault());

    const ro = new ResizeObserver(() => this.measure());
    ro.observe(this.canvas);
    this.cleanup.push(() => ro.disconnect());
    this.measure();
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    for (const fn of this.cleanup) fn();
    this.listeners.clear();
    this.board.destroy();
  }

  private listen<K extends keyof HTMLElementEventMap>(
    target: HTMLElement,
    type: K,
    handler: (e: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ): void {
    target.addEventListener(type, handler, options);
    this.cleanup.push(() => target.removeEventListener(type, handler, options));
  }

  // ---- Zustand für die UI ---------------------------------------------------

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getState(): EditorState {
    return this.state;
  }

  private computeState(): EditorState {
    return {
      ...this.board.getState(),
      tool: this.tool,
      zoom: this.camera.z,
      readonly: this.readonly,
      gridSnap: this.gridSnap,
    };
  }

  private emit(): void {
    const next = this.computeState();
    const prev = this.state;
    const changed = (Object.keys(next) as (keyof EditorState)[]).some((k) => next[k] !== prev[k]);
    if (!changed) return;
    this.state = next;
    for (const l of this.listeners) l();
  }

  // ---- Einstellungen --------------------------------------------------------

  setTool(tool: ToolId): void {
    if (this.readonly && tool !== "select" && tool !== "hand") return;
    this.tool = tool;
    this.hoverId = null;
    this.updateCursor();
    this.requestRender();
    this.emit();
  }

  setReadonly(readonly: boolean): void {
    this.readonly = readonly;
    if (readonly && this.tool !== "hand") this.tool = "select";
    this.requestRender();
    this.emit();
  }

  setGridSnap(on: boolean): void {
    this.gridSnap = on;
    this.emit();
  }

  setTheme(theme: CanvasTheme): void {
    this.theme = theme;
    this.requestRender();
  }

  /** Leertaste gedrückt: vorübergehend verschieben statt auswählen. */
  setSpacePan(on: boolean): void {
    this.spacePan = on;
    this.updateCursor();
  }

  // ---- Kamera ---------------------------------------------------------------

  getCamera(): Camera {
    return this.camera;
  }

  setCamera(camera: Camera): void {
    this.camera = { ...camera, z: clampZoom(camera.z) };
    this.requestRender();
    this.emit();
  }

  worldToScreen(p: Vec): Vec {
    return worldToScreen(this.camera, p);
  }

  screenToWorld(p: Vec): Vec {
    return screenToWorld(this.camera, p);
  }

  viewport(): Box {
    return viewportBox(this.camera, this.width, this.height);
  }

  private center(): Vec {
    return { x: this.width / 2, y: this.height / 2 };
  }

  zoomIn(): void {
    this.setCamera(zoomAt(this.camera, this.center(), this.camera.z * ZOOM_STEP));
  }

  zoomOut(): void {
    this.setCamera(zoomAt(this.camera, this.center(), this.camera.z / ZOOM_STEP));
  }

  resetZoom(): void {
    this.setCamera(zoomAt(this.camera, this.center(), 1));
  }

  zoomToFit(): void {
    const box = unionBoxes(this.board.store.sorted().map(shapeBounds));
    if (box) this.setCamera(fitBox(box, this.width, this.height));
    else this.setCamera({ x: -this.width / 2, y: -this.height / 2, z: 1 });
  }

  // ---- Befehle (im Lesemodus gesperrt) --------------------------------------

  undo(): void {
    if (!this.readonly) this.board.undo();
  }

  redo(): void {
    if (!this.readonly) this.board.redo();
  }

  deleteSelected(): void {
    if (!this.readonly) this.board.deleteSelected();
  }

  duplicateSelected(): void {
    if (!this.readonly) this.board.duplicateSelected();
  }

  selectAll(): void {
    this.board.selectAll();
  }

  clearSelection(): void {
    this.board.clearSelection();
  }

  copySelected(): string | null {
    return this.board.copySelected();
  }

  cutSelected(): string | null {
    if (this.readonly) return null;
    const text = this.board.copySelected();
    this.board.deleteSelected();
    return text;
  }

  paste(text: string): boolean {
    return !this.readonly && this.board.paste(text, this.viewport());
  }

  nudge(dx: number, dy: number): void {
    if (!this.readonly) this.board.translate(this.board.getSelection(), dx, dy);
  }

  bringForward(): void {
    if (!this.readonly) this.board.bringForward();
  }

  sendBackward(): void {
    if (!this.readonly) this.board.sendBackward();
  }

  bringToFront(): void {
    if (!this.readonly) this.board.bringToFront();
  }

  sendToBack(): void {
    if (!this.readonly) this.board.sendToBack();
  }

  // ---- Darstellung ------------------------------------------------------------

  private measure(): void {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.width = rect.width;
    this.height = rect.height;
    this.renderer.resize(rect.width, rect.height, dpr);
    if (!this.initialized && rect.width > 0) {
      this.initialized = true;
      this.zoomToFit();
    }
    this.requestRender();
  }

  requestRender(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const t0 = performance.now();
      this.renderer.render(this.board.store, this.camera, this.theme, this.overlay(), {
        grid: true,
      });
      this.onFrame?.({ drawn: this.renderer.lastDrawn, ms: performance.now() - t0 });
    });
  }

  private selectionFrame(): Frame | null {
    return frameOf(this.board.selectedShapes());
  }

  private overlay(): Overlay {
    const selected = this.board.selectedShapes();
    const i = this.interaction;
    const busy = i !== null && i.kind !== "pan" && !(i.kind === "move" && !i.started);
    const single = selected.length === 1 ? selected[0] : undefined;
    const lineEnds = single?.type === "line" && !busy ? lineWorldPoints(single) : null;
    const hover = this.hoverId && !busy ? (this.board.store.get(this.hoverId) ?? null) : null;
    return {
      frame: lineEnds || (busy && i?.kind === "create") ? null : frameOf(selected),
      handles: !this.readonly && !busy,
      lineEnds: this.readonly ? null : lineEnds,
      selected,
      hover,
      marquee: i?.kind === "marquee" ? boxFromCorners(i.origin, i.current) : null,
      guides: this.guides,
    };
  }

  private updateCursor(hit?: HandleHit | null, overShape = false): void {
    const i = this.interaction;
    let cursor = "default";
    if (i?.kind === "pan") cursor = "grabbing";
    else if (this.spacePan || this.tool === "hand") cursor = "grab";
    else if (this.tool !== "select") cursor = "crosshair";
    else if (i?.kind === "resize") cursor = RESIZE_CURSORS[i.handle];
    else if (i?.kind === "rotate") cursor = "grabbing";
    else if (hit?.kind === "resize") cursor = RESIZE_CURSORS[hit.handle];
    else if (hit?.kind === "rotate") cursor = "grab";
    else if (hit?.kind === "line-end") cursor = "move";
    else if (overShape && !this.readonly) cursor = "move";
    if (this.canvas.style.cursor !== cursor) this.canvas.style.cursor = cursor;
  }

  // ---- Eingabe ---------------------------------------------------------------

  private screenPoint(e: PointerEvent | WheelEvent): Vec {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private hitHandle(screen: Vec): HandleHit | null {
    if (this.readonly) return null;
    const selected = this.board.selectedShapes();
    const single = selected.length === 1 ? selected[0] : undefined;
    if (single?.type === "line") {
      const ends = lineWorldPoints(single);
      for (const end of [1, 0] as const) {
        const p = this.worldToScreen(ends[end]);
        if (dist(p, screen) <= HANDLE_HIT) return { kind: "line-end", end };
      }
      return null;
    }
    const frame = frameOf(selected);
    if (!frame) return null;
    const rot = this.worldToScreen(
      rotateHandlePosition(frame, ROTATE_HANDLE_OFFSET / this.camera.z),
    );
    if (dist(rot, screen) <= HANDLE_HIT) return { kind: "rotate" };
    const small = Math.min(frame.w, frame.h) * this.camera.z < HANDLE_SIZE * 4;
    for (const handle of HANDLES) {
      if (small && handle.length === 1) continue;
      const p = this.worldToScreen(handlePosition(frame, handle));
      if (Math.abs(p.x - screen.x) <= HANDLE_HIT && Math.abs(p.y - screen.y) <= HANDLE_HIT) {
        return { kind: "resize", handle };
      }
    }
    return null;
  }

  private readonly onPointerDown = (e: PointerEvent) => {
    this.canvas.setPointerCapture(e.pointerId);
    const screen = this.screenPoint(e);

    if (e.pointerType === "touch") {
      this.touches.set(e.pointerId, screen);
      if (this.touches.size === 2) {
        this.cancelInteraction();
        this.startPinch();
        return;
      }
      if (this.touches.size > 2) return;
    }

    if (e.button === 1 || (e.button === 0 && (this.spacePan || this.tool === "hand"))) {
      this.interaction = { kind: "pan", last: screen, pointerId: e.pointerId };
      this.updateCursor();
      return;
    }
    if (e.button !== 0) return;

    const world = this.screenToWorld(screen);
    if (this.tool === "rect" || this.tool === "ellipse" || this.tool === "line") {
      if (this.readonly) return;
      this.startCreate(this.tool, world, screen);
      return;
    }
    this.startSelect(screen, world, e.shiftKey);
  };

  private startCreate(type: ShapeType, world: Vec, screen: Vec): void {
    const origin = this.gridSnap ? snapToGrid(world) : world;
    this.board.mark();
    const id = this.board.createShape({
      type,
      ...(type === "line"
        ? lineFromPoints(origin, origin)
        : { x: origin.x, y: origin.y, w: 0, h: 0, rotation: 0 }),
      ...defaultStyle(type),
    });
    this.board.clearSelection();
    this.interaction = { kind: "create", id, type, origin, screenOrigin: screen };
  }

  private startSelect(screen: Vec, world: Vec, shift: boolean): void {
    const handle = this.hitHandle(screen);
    const selected = this.board.selectedShapes();
    if (handle) {
      this.board.mark();
      if (handle.kind === "line-end" && selected[0]) {
        this.interaction = { kind: "line-end", end: handle.end, start: selected[0] };
      } else if (handle.kind === "rotate") {
        const frame = frameOf(selected);
        if (!frame) return;
        this.interaction = {
          kind: "rotate",
          center: frame.center,
          startAngle: Math.atan2(world.y - frame.center.y, world.x - frame.center.x),
          starts: selected,
        };
      } else if (handle.kind === "resize") {
        const frame = frameOf(selected);
        if (!frame) return;
        this.interaction = { kind: "resize", handle: handle.handle, frame, starts: selected };
      }
      this.updateCursor();
      this.requestRender();
      return;
    }

    const hit = this.board.store.hitTest(world, HIT_TOLERANCE / this.camera.z);
    if (!hit) {
      const base = shift ? this.board.getSelection() : [];
      if (!shift) this.board.clearSelection();
      this.interaction = { kind: "marquee", origin: world, current: world, base };
      return;
    }

    let selectOnlyOnClick: string | null = null;
    if (shift) {
      this.board.toggle(hit.id);
      if (!this.board.isSelected(hit.id)) return;
    } else if (!this.board.isSelected(hit.id)) {
      this.board.select([hit.id]);
    } else if (this.board.getSelection().length > 1) {
      selectOnlyOnClick = hit.id;
    }
    if (this.readonly) return;

    const starts = this.board.selectedShapes();
    const ids = new Set(starts.map((s) => s.id));
    const candidates = this.board.store
      .search(this.viewport())
      .filter((s) => !ids.has(s.id))
      .map((s) => outlineBox([s]))
      .filter((b): b is Box => b !== null);
    this.interaction = {
      kind: "move",
      screenOrigin: screen,
      origin: world,
      started: false,
      starts,
      startBox: outlineBox(starts) ?? shapeBounds(hit),
      candidates,
      selectOnlyOnClick,
    };
  }

  private readonly onPointerMove = (e: PointerEvent) => {
    const screen = this.screenPoint(e);
    if (e.pointerType === "touch" && this.touches.has(e.pointerId)) {
      this.touches.set(e.pointerId, screen);
      if (this.pinch) {
        this.updatePinch();
        return;
      }
    }
    const i = this.interaction;
    if (!i) {
      this.updateHover(screen);
      return;
    }
    const world = this.screenToWorld(screen);
    const store = this.board.store;

    switch (i.kind) {
      case "pan": {
        this.setCamera(panBy(this.camera, { x: screen.x - i.last.x, y: screen.y - i.last.y }));
        i.last = screen;
        return;
      }
      case "create": {
        const p = this.gridSnap ? snapToGrid(world) : world;
        if (i.type === "line") {
          store.transact(() =>
            store.update(i.id, lineFromPoints(i.origin, e.shiftKey ? snap45(i.origin, p) : p)),
          );
        } else {
          let w = p.x - i.origin.x;
          let h = p.y - i.origin.y;
          if (e.shiftKey) {
            const size = Math.max(Math.abs(w), Math.abs(h));
            w = Math.sign(w || 1) * size;
            h = Math.sign(h || 1) * size;
          }
          const box = boxFromCorners(i.origin, { x: i.origin.x + w, y: i.origin.y + h });
          store.transact(() =>
            store.update(i.id, {
              x: box.minX,
              y: box.minY,
              w: box.maxX - box.minX,
              h: box.maxY - box.minY,
            }),
          );
        }
        return;
      }
      case "move": {
        if (!i.started) {
          if (dist(screen, i.screenOrigin) < DRAG_THRESHOLD) return;
          i.started = true;
          this.board.mark();
          this.hoverId = null;
        }
        let dx = world.x - i.origin.x;
        let dy = world.y - i.origin.y;
        if (e.shiftKey) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        const moved = {
          minX: i.startBox.minX + dx,
          minY: i.startBox.minY + dy,
          maxX: i.startBox.maxX + dx,
          maxY: i.startBox.maxY + dy,
        };
        const snap = e.altKey
          ? { dx: 0, dy: 0, guides: [] }
          : snapBox(
              moved,
              i.candidates,
              SNAP_THRESHOLD / this.camera.z,
              this.gridSnap ? GRID_SIZE : 0,
            );
        this.guides = snap.guides;
        store.transact(() => {
          for (const s of i.starts) {
            store.update(s.id, { x: s.x + dx + snap.dx, y: s.y + dy + snap.dy });
          }
        });
        return;
      }
      case "resize": {
        const patches =
          i.starts.length === 1 && i.starts[0]
            ? new Map([[i.starts[0].id, resizeSingle(i.starts[0], i.handle, world, e.shiftKey)]])
            : resizeGroup(i.starts, i.frame, i.handle, world, e.shiftKey);
        store.transact(() => patches.forEach((patch, id) => store.update(id, patch)));
        return;
      }
      case "rotate": {
        const patches = rotateShapes(i.starts, i.center, i.startAngle, world, e.shiftKey);
        store.transact(() => patches.forEach((patch, id) => store.update(id, patch)));
        return;
      }
      case "line-end": {
        const [a, b] = lineWorldPoints(i.start);
        const fixed = i.end === 0 ? b : a;
        const p = e.shiftKey ? snap45(fixed, world) : world;
        store.transact(() => store.update(i.start.id, moveLineEnd(i.start, i.end, p)));
        return;
      }
      case "marquee": {
        i.current = world;
        const box = boxFromCorners(i.origin, world);
        const inside = store
          .search(box)
          .filter((s) => boxContains(box, shapeBounds(s)))
          .map((s) => s.id);
        this.board.select([...i.base, ...inside]);
        this.requestRender();
        return;
      }
    }
  };

  private updateHover(screen: Vec): void {
    if (this.tool !== "select" || this.spacePan) {
      this.updateCursor();
      return;
    }
    const handle = this.hitHandle(screen);
    const hit = handle
      ? null
      : this.board.store.hitTest(this.screenToWorld(screen), HIT_TOLERANCE / this.camera.z);
    const id = hit?.id ?? null;
    if (id !== this.hoverId) {
      this.hoverId = id;
      this.requestRender();
    }
    this.updateCursor(handle, hit !== null);
  }

  private readonly onPointerUp = (e: PointerEvent) => {
    if (e.pointerType === "touch") {
      this.touches.delete(e.pointerId);
      if (this.pinch) {
        if (this.touches.size < 2) this.pinch = null;
        return;
      }
    }
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    const i = this.interaction;
    if (!i) return;
    this.interaction = null;
    this.guides = [];

    if (i.kind === "create") this.finishCreate(i, this.screenPoint(e));
    else if (i.kind === "move" && !i.started && i.selectOnlyOnClick) {
      this.board.select([i.selectOnlyOnClick]);
    }
    if (i.kind !== "pan" && i.kind !== "marquee") this.board.mark();
    this.updateCursor();
    this.requestRender();
  };

  private readonly onPointerLeave = () => {
    if (!this.interaction && this.hoverId) {
      this.hoverId = null;
      this.requestRender();
    }
  };

  private finishCreate(i: Extract<Interaction, { kind: "create" }>, screen: Vec): void {
    const store = this.board.store;
    if (dist(screen, i.screenOrigin) < DRAG_THRESHOLD) {
      if (i.type === "line") {
        store.transact(() => store.delete(i.id));
        return;
      }
      // Klick ohne Ziehen: Form in Standardgröße, mittig unter dem Zeiger
      store.transact(() =>
        store.update(i.id, {
          x: i.origin.x - DEFAULT_SIZE / 2,
          y: i.origin.y - DEFAULT_SIZE / 2,
          w: DEFAULT_SIZE,
          h: DEFAULT_SIZE,
        }),
      );
    }
    this.board.select([i.id]);
    this.setTool("select");
  }

  private cancelInteraction(): void {
    const i = this.interaction;
    this.interaction = null;
    this.guides = [];
    if (i?.kind === "create") this.board.store.transact(() => this.board.store.delete(i.id));
    this.board.mark();
    this.requestRender();
  }

  private startPinch(): void {
    const [a, b] = [...this.touches.values()];
    if (!a || !b) return;
    this.pinch = {
      distance: Math.max(1, dist(a, b)),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      camera: this.camera,
    };
  }

  private updatePinch(): void {
    const pinch = this.pinch;
    const [a, b] = [...this.touches.values()];
    if (!pinch || !a || !b) return;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const scale = dist(a, b) / pinch.distance;
    const zoomed = zoomAt(pinch.camera, pinch.mid, pinch.camera.z * scale);
    this.setCamera(panBy(zoomed, { x: mid.x - pinch.mid.x, y: mid.y - pinch.mid.y }));
  }

  private readonly onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const screen = this.screenPoint(e);
    // Trackpad-Pinch kommt als Wheel mit ctrlKey. Mausrad (Zeilen-Modus oder grobe Schritte) zoomt
    // ebenfalls, Trackpad-Scrollen verschiebt.
    const mouseWheel =
      e.deltaMode !== 0 ||
      (e.deltaX === 0 && Math.abs(e.deltaY) >= 100 && Number.isInteger(e.deltaY));
    if (e.ctrlKey || e.metaKey || mouseWheel) {
      const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      const factor = Math.exp(-delta * (e.ctrlKey && !mouseWheel ? 0.01 : 0.002));
      this.setCamera(zoomAt(this.camera, screen, this.camera.z * factor));
      return;
    }
    const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
    const dy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY;
    this.setCamera(panBy(this.camera, { x: -dx, y: -dy }));
  };
}

function snapToGrid(p: Vec): Vec {
  return { x: Math.round(p.x / GRID_SIZE) * GRID_SIZE, y: Math.round(p.y / GRID_SIZE) * GRID_SIZE };
}

/** Richtung auf Vielfache von 45° einrasten (Linien mit Shift). */
function snap45(origin: Vec, p: Vec): Vec {
  const dx = p.x - origin.x;
  const dy = p.y - origin.y;
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  const length = Math.hypot(dx, dy);
  return { x: origin.x + Math.cos(angle) * length, y: origin.y + Math.sin(angle) * length };
}
