import { TECH_LIMITS } from "@wytboard/shared";
import type * as Y from "yjs";
import { Board, NEIGHBOR_DIRECTIONS, type BoardState, type NeighborDirection } from "./board.js";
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
import {
  boxContains,
  boxFromCorners,
  boxFromPoints,
  unionBoxes,
  type Box,
} from "./geometry/box.js";
import {
  anchorPoint,
  connectorPath,
  connectorPoints,
  LABEL_FONT_SIZE,
  pointOnPath,
  shapeBounds,
  shapeCenter,
  toLocal,
} from "./geometry/shape.js";
import { dist, type Vec } from "./geometry/vec.js";
import { frameEntries, type FrameEntry } from "./frames.js";
import {
  KANBAN_HEADER,
  KANBAN_PAD,
  KANBAN_TITLE_FONT,
  columnIndexAt,
  footerBox,
  headerBox,
  inBox,
} from "./kanban.js";
import { mindNodeSize } from "./mindmap.js";
import { snapBox, type Guide } from "./interaction/snap.js";
import { TextEditor, type TextEditorStyle } from "./interaction/text-editor.js";
import {
  HANDLES,
  frameOf,
  handlePosition,
  outlineBox,
  resizeGroup,
  resizeSingle,
  rotateHandlePosition,
  rotateShapes,
  translatePatch,
  type Frame,
  type Handle,
} from "./interaction/transform.js";
import {
  DEFAULT_FONT_SIZE,
  DEFAULT_STROKE_WIDTH,
  STICKY_COLORS,
  STICKY_SIZE,
  TEXT_FONT_SIZE,
  hasText,
  isBound,
  isKanban,
  isMindNode,
  type ConnectorEnd,
  type DrawPoint,
  type MindSide,
  type PaletteColor,
  type Route,
  type Shape,
  type ShapePatch,
  type StickyColor,
} from "./model/shape.js";
import { HIT_TOLERANCE_PX, FRAME_TITLE_PX } from "./model/store.js";
import {
  GRID_SIZE,
  HANDLE_SIZE,
  ROTATE_HANDLE_OFFSET,
  Renderer,
  renderThumbnail,
  type Overlay,
} from "./renderer/renderer.js";
import { LINE_HEIGHT, SHAPE_TEXT_PADDING, STICKY_PADDING, TEXT_PADDING } from "./renderer/text.js";
import {
  cameraForView,
  viewOfCamera,
  type LocalPresence,
  type PeerPresence,
  type ViewCenter,
} from "./presence.js";
import type { CanvasTheme, ImageProvider } from "./theme.js";

export const TOOLS = [
  "select",
  "hand",
  "sticky",
  "text",
  "rect",
  "ellipse",
  "diamond",
  "connector",
  "draw",
  "eraser",
  "frame",
  "mindmap",
  "kanban",
] as const;
export type ToolId = (typeof TOOLS)[number];

export interface EditorState extends BoardState {
  tool: ToolId;
  zoom: number;
  readonly: boolean;
  gridSnap: boolean;
  /** Form, deren Text gerade bearbeitet wird */
  editingId: string | null;
  /** Läuft gerade eine Geste (Ziehen, Zeichnen …)? Dann z. B. keine Kontextleiste zeigen */
  busy: boolean;
  /** Auswahlrahmen in Bildschirmkoordinaten (für die Kontextleiste) */
  selectionBox: Box | null;
  /** Zählt Änderungen an ausgewählten Formen – damit die Kontextleiste Farben aktualisiert */
  selectionVersion: number;
}

export interface EditorOptions {
  canvas: HTMLCanvasElement;
  doc: Y.Doc;
  theme: CanvasTheme;
  readonly?: boolean;
  images?: ImageProvider;
  /** Eigene Präsenz (Cursor, Auswahl, Sicht) – die Web-App verteilt sie über den Sync */
  onPresence?: (presence: LocalPresence) => void;
  /** Eigene Eingabe auf dem Canvas (z. B. um den Folgen-Modus zu beenden) */
  onUserInput?: () => void;
  /** Texte, die die Engine selbst setzt (i18n bleibt in der Web-App) */
  labels?: Partial<EditorLabels>;
  /** ID der eigenen Person – wird als Autor neuer Stickies gespeichert */
  authorId?: string;
  /** Name zu einer Autor-ID (Mitglieder, Gäste); null = unbekannt */
  resolveAuthor?: (id: string) => string | null;
}

/** Zahl an einer Form; `highlight` = eigene Beteiligung hervorheben */
export interface Badge {
  count: number;
  highlight: boolean;
}

/** Klick auf eine passende Form meldet sie (`alt` = Alt/Option gedrückt) statt sie auszuwählen. */
export interface Picker {
  accepts: (shape: Shape) => boolean;
  pick: (id: string, alt: boolean) => void;
}

export interface EditorLabels {
  frame: string;
  kanban: string;
  /** Spalten eines neuen Kanban-Boards */
  kanbanColumns: string[];
  newColumn: string;
  addCard: string;
}

const DEFAULT_LABELS: EditorLabels = {
  frame: "Frame",
  kanban: "Kanban",
  kanbanColumns: ["To Do", "In Arbeit", "Erledigt"],
  newColumn: "Neue Spalte",
  addCard: "Karte",
};

const DRAG_THRESHOLD = 3;
const SNAP_THRESHOLD = 6;
const HANDLE_HIT = HANDLE_SIZE;
/** Abstand in Bildschirmpixeln, ab dem ein Konnektor an einem Anker statt am Rand andockt */
const ANCHOR_SNAP_PX = 12;
/** Standardgrößen für Formen, die per Klick (ohne Ziehen) entstehen */
const DEFAULT_SIZE = 100;
const DEFAULT_FRAME = { w: 800, h: 450 };
const MAX_IMAGE_SIZE = 800;
const DRAW_SIZE = 4;
const ZOOM_STEP = 1.25;
/** Abstand der „+“-Griffe am Sticky vom Rand und ihr Trefferradius (Bildschirmpixel) */
const PLUS_OFFSET = 28;
const PLUS_HIT = 12;
const ANCHORS: [number, number][] = [
  [0.5, 0],
  [1, 0.5],
  [0.5, 1],
  [0, 0.5],
];

type Interaction =
  | { kind: "pan"; last: Vec }
  | {
      kind: "create";
      id: string;
      type: "rect" | "ellipse" | "diamond" | "frame";
      origin: Vec;
      screenOrigin: Vec;
    }
  | { kind: "connect"; id: string; screenOrigin: Vec }
  | { kind: "draw"; points: DrawPoint[]; pen: boolean }
  | { kind: "erase"; erased: Set<string> }
  | {
      kind: "move";
      screenOrigin: Vec;
      origin: Vec;
      started: boolean;
      ids: string[];
      starts: Shape[];
      startBox: Box;
      candidates: Box[];
      selectOnlyOnClick: string | null;
    }
  | { kind: "resize"; handle: Handle; frame: Frame; starts: Shape[]; keepAspect: boolean }
  | { kind: "rotate"; center: Vec; startAngle: number; starts: Shape[] }
  | { kind: "line-end"; end: "start" | "end"; id: string }
  | { kind: "marquee"; origin: Vec; current: Vec; base: readonly string[] };

type HandleHit =
  | { kind: "resize"; handle: Handle }
  | { kind: "rotate" }
  | { kind: "line-end"; end: "start" | "end" };

interface Binding {
  end: ConnectorEnd;
  target: Shape | null;
  anchors: Vec[];
  active: Vec | null;
}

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

const CORNERS: Handle[] = ["nw", "ne", "se", "sw"];

/**
 * Editor: verbindet Board (Daten), Kamera, Renderer und Eingabe für ein <canvas>.
 * Kennt kein React und keine API – Daten, Rechte, Bilder und Theme kommen von außen (ADR-001).
 */
export class Editor {
  readonly board: Board;
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: Renderer;
  private readonly textEditor: TextEditor;
  private readonly images: ImageProvider | undefined;
  private readonly labels: EditorLabels;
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
  private binding: Binding | null = null;
  /** Bearbeiteter Text; `column` = Name einer Kanban-Spalte statt des Frame-Namens */
  private editing: { id: string; isNew: boolean; column?: string } | null = null;
  private stickyColor: StickyColor = "yellow";
  private peers: readonly PeerPresence[] = [];
  private cursorWorld: Vec | null = null;
  private readonly onPresence: ((presence: LocalPresence) => void) | undefined;
  private readonly onUserInput: (() => void) | undefined;
  private readonly authorId: string | undefined;
  private readonly resolveAuthor: ((id: string) => string | null) | undefined;
  private spacePan = false;
  private readonly touches = new Map<number, Vec>();
  private pinch: { distance: number; mid: Vec; camera: Camera } | null = null;
  private frame = 0;
  private initialized = false;
  private selectionVersion = 0;
  /** Zahlen an Formen (z. B. Punkte eines Votings) – Bedeutung kennt nur die Web-App */
  private badges: ReadonlyMap<string, Badge> | null = null;
  /** Auswahlmodus von außen (z. B. Abstimmen): Klick wählt nicht aus, sondern meldet die Form */
  private picker: Picker | null = null;
  /** Nur diese Form hervorheben, alles andere abdunkeln (Präsentation) */
  private spotlightId: string | null = null;
  /** Stelle wählen (z. B. Kommentar setzen): Klick meldet Punkt und getroffene Form */
  private placing: ((at: { world: Vec; shapeId: string | null }) => void) | null = null;
  private readonly cameraListeners = new Set<() => void>();
  private state: EditorState;
  private readonly listeners = new Set<() => void>();
  private readonly cleanup: (() => void)[] = [];
  /** Wird nach jedem gezeichneten Frame aufgerufen (Messung, Tests) */
  onFrame: ((info: { drawn: number; ms: number }) => void) | null = null;

  constructor(options: EditorOptions) {
    this.canvas = options.canvas;
    this.theme = options.theme;
    this.readonly = options.readonly ?? false;
    this.images = options.images;
    this.labels = { ...DEFAULT_LABELS, ...options.labels };
    this.onPresence = options.onPresence;
    this.onUserInput = options.onUserInput;
    this.authorId = options.authorId;
    this.resolveAuthor = options.resolveAuthor;
    this.board = new Board(options.doc);
    this.renderer = new Renderer(this.canvas);
    this.renderer.setFont(this.theme.fontFamily);
    this.textEditor = new TextEditor(
      this.canvas.parentElement ?? document.body,
      {
        input: (text) => this.onTextInput(text),
        commit: () => this.finishEditing(),
        tab: (shift) => this.onTextTab(shift),
        enter: () => this.onTextEnter(),
      },
      () => {
        const type = this.board.store.get(this.editing?.id ?? "")?.type;
        return type === "frame" || type === "connector";
      },
    );
    this.board.setMindSizer((s) => mindNodeSize(s, this.renderer.measure));
    this.state = this.computeState();

    this.cleanup.push(
      this.board.store.subscribe((changed) => {
        if (this.board.getSelection().some((id) => changed.has(id))) this.selectionVersion++;
        if (this.editing && !this.board.store.has(this.editing.id)) this.textEditor.close(false);
        this.requestRender();
        this.emit();
      }),
    );
    this.cleanup.push(
      this.board.subscribe(() => {
        this.requestRender();
        this.emit();
        this.emitPresence();
      }),
    );
    this.listen(this.canvas, "pointerdown", this.onPointerDown);
    this.listen(this.canvas, "pointermove", this.onPointerMove);
    this.listen(this.canvas, "pointerup", this.onPointerUp);
    this.listen(this.canvas, "pointercancel", this.onPointerUp);
    this.listen(this.canvas, "pointerleave", this.onPointerLeave);
    this.listen(this.canvas, "dblclick", this.onDoubleClick);
    this.listen(this.canvas, "wheel", this.onWheel, { passive: false });
    this.listen(this.canvas, "contextmenu", (e: Event) => e.preventDefault());

    const ro = new ResizeObserver(() => this.measure());
    ro.observe(this.canvas);
    this.cleanup.push(() => ro.disconnect());
    this.measure();
  }

  destroy(): void {
    this.cameraListeners.clear();
    this.textEditor.close();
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
    const i = this.interaction;
    const busy = i !== null && !(i.kind === "move" && !i.started) && i.kind !== "pan";
    const box = this.board.selectedShapes().length
      ? outlineBox(this.board.selectedShapes(), this.board.store.lookup)
      : null;
    let selectionBox: Box | null = null;
    if (box) {
      const a = this.worldToScreen({ x: box.minX, y: box.minY });
      const b = this.worldToScreen({ x: box.maxX, y: box.maxY });
      selectionBox = { minX: a.x, minY: a.y, maxX: b.x, maxY: b.y };
    }
    return {
      ...this.board.getState(),
      tool: this.tool,
      zoom: this.camera.z,
      readonly: this.readonly,
      gridSnap: this.gridSnap,
      editingId: this.editing?.id ?? null,
      busy,
      selectionBox,
      selectionVersion: this.selectionVersion,
    };
  }

  private emit(): void {
    const next = this.computeState();
    const prev = this.state;
    const sameBox = (a: Box | null, b: Box | null) =>
      a === b ||
      (a !== null &&
        b !== null &&
        a.minX === b.minX &&
        a.minY === b.minY &&
        a.maxX === b.maxX &&
        a.maxY === b.maxY);
    const changed = (Object.keys(next) as (keyof EditorState)[]).some((k) =>
      k === "selectionBox" ? !sameBox(next[k], prev[k]) : next[k] !== prev[k],
    );
    if (!changed) return;
    this.state = next;
    for (const l of this.listeners) l();
  }

  // ---- Einstellungen --------------------------------------------------------

  setTool(tool: ToolId): void {
    if (this.readonly && tool !== "select" && tool !== "hand") return;
    this.textEditor.close();
    this.tool = tool;
    this.hoverId = null;
    this.updateCursor();
    this.requestRender();
    this.emit();
  }

  setReadonly(readonly: boolean): void {
    this.readonly = readonly;
    if (readonly) {
      this.textEditor.close();
      if (this.tool !== "hand") this.tool = "select";
    }
    this.requestRender();
    this.emit();
  }

  setGridSnap(on: boolean): void {
    this.gridSnap = on;
    this.emit();
  }

  setTheme(theme: CanvasTheme): void {
    this.theme = theme;
    this.renderer.setFont(theme.fontFamily);
    this.renderer.invalidateText();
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
    for (const l of this.cameraListeners) l();
    this.requestRender();
    this.emit();
    this.emitPresence();
  }

  // ---- Präsenz ----------------------------------------------------------------

  /** Andere Personen (Cursor, Auswahl) – kommt von der Web-App aus der Awareness. */
  setPeers(peers: readonly PeerPresence[]): void {
    this.peers = peers;
    this.requestRender();
  }

  /** Aktueller Sichtbereich als Mitte + Zoom (für den Folgen-Modus anderer). */
  getView(): ViewCenter {
    return viewOfCamera(this.camera, this.width, this.height);
  }

  /** Folgen-Modus: denselben Ausschnitt zeigen wie eine andere Person. */
  followView(view: ViewCenter): void {
    this.setCamera(cameraForView(view, this.width, this.height));
  }

  private emitPresence(): void {
    this.onPresence?.({
      cursor: this.cursorWorld,
      selection: this.board.getSelection(),
      view: this.getView(),
    });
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

  private contentBox(): Box | null {
    return unionBoxes(
      this.board.store.sorted().map((s) => shapeBounds(s, this.board.store.lookup)),
    );
  }

  /** Kamera auf eine Form einpassen (z. B. Frame aus der Frame-Liste) und sie auswählen. */
  zoomToShape(id: string, options: { select?: boolean; padding?: number } = {}): void {
    const s = this.board.store.get(id);
    if (!s) return;
    this.setCamera(
      fitBox(shapeBounds(s, this.board.store.lookup), this.width, this.height, options.padding),
    );
    if (options.select ?? true) this.board.select([id]);
  }

  // ---- Workshop (Sprint 5a) -------------------------------------------------

  /** Zahlen an Formen anzeigen (null = keine). */
  setBadges(badges: ReadonlyMap<string, Badge> | null): void {
    this.badges = badges;
    this.requestRender();
  }

  /** Auswahlmodus von außen setzen bzw. beenden (null). */
  setPicker(picker: Picker | null): void {
    this.picker = picker;
    if (picker) {
      this.textEditor.close();
      this.board.select([]);
    }
    this.hoverId = null;
    this.updateCursor();
    this.requestRender();
  }

  /** Bei jeder Kamera-Änderung (Verschieben, Zoomen) – z. B. für DOM-Overlays wie Kommentar-Pins. */
  onCameraChange(listener: () => void): () => void {
    this.cameraListeners.add(listener);
    return () => this.cameraListeners.delete(listener);
  }

  /**
   * Stelle wählen: Der nächste Klick meldet Weltpunkt und getroffene Form (Frames zählen nicht,
   * außer man klickt auf den Frame selbst) – auch im Lesemodus. null beendet den Modus.
   */
  setPlacing(callback: ((at: { world: Vec; shapeId: string | null }) => void) | null): void {
    this.placing = callback;
    if (callback) this.textEditor.close();
    this.updateCursor();
  }

  /** Alles außer dieser Form abdunkeln (null = aus). */
  setSpotlight(id: string | null): void {
    this.spotlightId = id;
    this.requestRender();
  }

  /** Frame-Liste in Lesereihenfolge (für die Seitenleiste). */
  frameEntries(): FrameEntry[] {
    return frameEntries(this.board.store.sorted());
  }

  zoomToFit(): void {
    const box = this.contentBox();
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

  /**
   * Nachbar-Sticky neben dem ausgewählten (oder gerade bearbeiteten) Sticky anlegen und direkt
   * zum Schreiben öffnen. Gibt false zurück, wenn kein einzelnes Sticky ausgewählt ist.
   */
  addNeighborSticky(dir: NeighborDirection): boolean {
    if (this.readonly) return false;
    const id = this.editing?.id ?? this.singleSticky()?.id;
    if (!id) return false;
    this.textEditor.close();
    const created = this.board.createNeighborSticky(id, dir, this.authorId);
    if (!created) return false;
    this.startEditing(created, true);
    this.keepInView(created);
    return true;
  }

  /** Autor auf den ausgewählten Stickies ein- oder ausblenden. */
  setShowAuthor(show: boolean): void {
    if (this.readonly) return;
    this.board.updateShapes(this.board.getSelection(), (s) =>
      s.type === "sticky" ? { showAuthor: show } : null,
    );
  }

  /** Einzeln ausgewähltes Kanban-Board (für die Kontextleiste). */
  selectedKanban(): string | null {
    const selected = this.board.selectedShapes();
    const s = selected.length === 1 ? selected[0] : undefined;
    return isKanban(s) ? s.id : null;
  }

  addKanbanColumn(): void {
    const id = this.selectedKanban();
    if (this.readonly || !id) return;
    const column = this.board.addKanbanColumn(id, this.labels.newColumn);
    if (column) this.startEditing(id, false, column);
  }

  removeKanbanColumn(column: string): void {
    const id = this.selectedKanban();
    if (!this.readonly && id) this.board.removeKanbanColumn(id, column);
  }

  /** Neue Karte in einer Spalte, direkt zum Schreiben geöffnet. */
  private addKanbanCard(kanbanId: string, column: string, y?: number): void {
    const id = this.board.addKanbanCard(kanbanId, column, {
      authorId: this.authorId,
      color: this.stickyColor,
      ...(y !== undefined ? { y } : {}),
    });
    if (!id) return;
    this.startEditing(id, true);
    this.keepInView(id);
  }

  /** „+ Karte“-Bereich eines Kanban-Boards unter dem Weltpunkt. */
  private kanbanFooterAt(world: Vec): { kanbanId: string; column: string } | null {
    if (this.readonly) return null;
    const frame = this.board.store.frameAt(world);
    if (!isKanban(frame)) return null;
    const i = columnIndexAt(frame, world.x);
    if (!inBox(footerBox(frame, i), world)) return null;
    return { kanbanId: frame.id, column: frame.kanban.columns[i]!.id };
  }

  /** Spalten-Griffe am ausgewählten Kanban: × je Spalte, + für eine neue Spalte (Weltkoordinaten). */
  private kanbanMarks(): { at: Vec; kind: "add" | "remove"; run: () => void }[] {
    if (this.readonly || this.editing || this.tool !== "select") return [];
    const id = this.selectedKanban();
    const k = id ? this.board.store.get(id) : undefined;
    if (!isKanban(k)) return [];
    const z = this.camera.z;
    const cy = k.y + KANBAN_HEADER / 2;
    const marks: { at: Vec; kind: "add" | "remove"; run: () => void }[] = [];
    if (k.kanban.columns.length > 1) {
      k.kanban.columns.forEach((c, i) => {
        const box = headerBox(k, i);
        marks.push({
          at: { x: box.maxX - KANBAN_PAD - 6 / z, y: cy },
          kind: "remove",
          run: () => this.removeKanbanColumn(c.id),
        });
      });
    }
    if (k.kanban.columns.length < TECH_LIMITS.kanbanMaxColumns) {
      marks.push({
        at: { x: k.x + k.w + PLUS_OFFSET / z, y: cy },
        kind: "add",
        run: () => this.addKanbanColumn(),
      });
    }
    return marks;
  }

  private singleSticky(): Extract<Shape, { type: "sticky" }> | null {
    const selected = this.board.selectedShapes();
    const s = selected.length === 1 ? selected[0] : undefined;
    return s?.type === "sticky" ? s : null;
  }

  /**
   * Neuer Mindmap-Knoten am bearbeiteten bzw. einzeln ausgewählten Knoten: `child` (Tab) oder
   * `sibling` (Enter), direkt zum Schreiben geöffnet. False, wenn kein Mindmap-Knoten aktiv ist.
   */
  addMindNode(kind: "child" | "sibling", side?: MindSide): boolean {
    if (this.readonly) return false;
    const selected = this.board.selectedShapes();
    const id = this.editing?.id ?? (selected.length === 1 ? selected[0]?.id : undefined);
    if (!id || !isMindNode(this.board.store.get(id))) return false;
    this.textEditor.close();
    const created = this.board.addMindNode(id, kind, side);
    if (!created) return false;
    this.startEditing(created, true);
    this.keepInView(created);
    return true;
  }

  /** „+“-Griffe: am Sticky in alle vier Richtungen, am Mindmap-Knoten nach außen (Weltkoordinaten). */
  private plusHandles(): { at: Vec; run: () => void }[] {
    if (this.readonly || this.editing || this.tool !== "select") return [];
    const selected = this.board.selectedShapes();
    const single = selected.length === 1 ? selected[0] : undefined;
    if (isMindNode(single)) {
      const o = PLUS_OFFSET / this.camera.z;
      const cy = single.y + single.h / 2;
      const right = {
        at: { x: single.x + single.w + o, y: cy },
        run: () => this.addMindNode("child", "right"),
      };
      const left = { at: { x: single.x - o, y: cy }, run: () => this.addMindNode("child", "left") };
      const rootId = this.board.mindRoot(single.id);
      if (rootId === single.id) return [right, left];
      const root = rootId ? this.board.store.get(rootId) : undefined;
      const onLeft = root ? single.x + single.w / 2 < root.x + root.w / 2 : false;
      return [onLeft ? left : right];
    }
    const s = this.singleSticky();
    if (!s || s.rotation !== 0) return [];
    const o = PLUS_OFFSET / this.camera.z;
    const cx = s.x + s.w / 2;
    const cy = s.y + s.h / 2;
    const at: Record<NeighborDirection, Vec> = {
      up: { x: cx, y: s.y - o },
      right: { x: s.x + s.w + o, y: cy },
      down: { x: cx, y: s.y + s.h + o },
      left: { x: s.x - o, y: cy },
    };
    return NEIGHBOR_DIRECTIONS.map((dir) => ({
      at: at[dir],
      run: () => this.addNeighborSticky(dir),
    }));
  }

  /** Verschiebt die Kamera, falls die Form (teilweise) außerhalb des Sichtbereichs liegt. */
  private keepInView(id: string): void {
    const s = this.board.store.get(id);
    if (!s || this.width === 0) return;
    const b = shapeBounds(s, this.board.store.lookup);
    const vp = this.viewport();
    const margin = 40 / this.camera.z;
    let dx = 0;
    let dy = 0;
    if (b.maxX + margin > vp.maxX) dx = b.maxX + margin - vp.maxX;
    if (b.minX - margin < vp.minX) dx = b.minX - margin - vp.minX;
    if (b.maxY + margin > vp.maxY) dy = b.maxY + margin - vp.maxY;
    if (b.minY - margin < vp.minY) dy = b.minY - margin - vp.minY;
    if (dx || dy) this.setCamera({ ...this.camera, x: this.camera.x + dx, y: this.camera.y + dy });
  }

  /** Tab im Text-Overlay: bei Stickies ein Nachbar-Sticky (Shift = darunter), in Mindmaps ein Kind. */
  private onTextTab(shift: boolean): boolean {
    const s = this.editing ? this.board.store.get(this.editing.id) : undefined;
    if (isMindNode(s)) return this.addMindNode("child");
    if (s?.type !== "sticky") return false;
    return this.addNeighborSticky(shift ? "down" : "right");
  }

  /** Enter im Text-Overlay: in Mindmaps ein Geschwisterknoten (Shift+Enter = Zeilenumbruch). */
  private onTextEnter(): boolean {
    const s = this.editing ? this.board.store.get(this.editing.id) : undefined;
    return isMindNode(s) && this.addMindNode("sibling");
  }

  /** Farbe bzw. Pfeilspitzen der Auswahl ändern – jeweils nur, wo es zur Form passt. */
  setStyle(style: {
    color?: PaletteColor;
    startHead?: "none" | "arrow";
    endHead?: "none" | "arrow";
    dash?: boolean;
    route?: Route;
  }): void {
    if (this.readonly) return;
    const { color } = style;
    if (color && (STICKY_COLORS as readonly string[]).includes(color)) {
      this.stickyColor = color as StickyColor;
    }
    this.board.updateShapes(this.board.getSelection(), (s): ShapePatch | null => {
      switch (s.type) {
        case "sticky":
          return color && (STICKY_COLORS as readonly string[]).includes(color) ? { color } : null;
        case "rect":
        case "ellipse":
        case "diamond":
          return color ? { fill: color } : null;
        case "text":
        case "draw":
          return color ? { color } : null;
        case "connector": {
          const p: ShapePatch = {};
          if (color) p.stroke = color;
          if (style.startHead) p.startHead = style.startHead;
          if (style.endHead) p.endHead = style.endHead;
          if (style.dash !== undefined) p.dash = style.dash || null;
          if (style.route) p.route = style.route === "straight" ? null : style.route;
          return p;
        }
        default:
          return null;
      }
    });
  }

  /**
   * Bild einfügen (nach dem Upload durch die Web-App). Größe höchstens MAX_IMAGE_SIZE, mittig
   * unter `screen` oder in der Mitte des Sichtbereichs.
   */
  insertImage(assetId: string, width: number, height: number, screen?: Vec): string | null {
    if (this.readonly || width <= 0 || height <= 0) return null;
    const vp = this.viewport();
    let scale = Math.min(1, MAX_IMAGE_SIZE / Math.max(width, height));
    if (this.width > 0 && this.height > 0) {
      scale = Math.min(
        scale,
        (0.8 * (vp.maxX - vp.minX)) / width,
        (0.8 * (vp.maxY - vp.minY)) / height,
      );
    }
    const w = width * scale;
    const h = height * scale;
    const c = this.screenToWorld(screen ?? this.center());
    this.board.mark();
    const id = this.board.createShape({
      type: "image",
      assetId,
      x: c.x - w / 2,
      y: c.y - h / 2,
      w,
      h,
      rotation: 0,
    });
    this.board.reparent([id]);
    this.board.mark();
    this.board.select([id]);
    this.setTool("select");
    return id;
  }

  /**
   * Fertige Formen (z. B. aus einem Mermaid-Import oder von der KI) mittig im Sichtbereich bzw.
   * an `at` einfügen und auswählen; ein Undo-Schritt. Passt das Ergebnis nicht ins Bild, zoomt
   * die Kamera heraus.
   */
  insertShapes(shapes: readonly Shape[], at?: Vec): string[] {
    if (this.readonly || shapes.length === 0) return [];
    const local = new Map(shapes.map((s) => [s.id, s]));
    const bounds = unionBoxes(shapes.map((s) => shapeBounds(s, (id) => local.get(id))));
    if (!bounds) return [];
    const vp = this.viewport();
    // Mit `at`: linke obere Ecke dorthin (z. B. neben die Auswahl), sonst mittig ins Bild
    const offset = at
      ? { x: at.x - bounds.minX, y: at.y - bounds.minY }
      : {
          x: (vp.minX + vp.maxX) / 2 - (bounds.minX + bounds.maxX) / 2,
          y: (vp.minY + vp.maxY) / 2 - (bounds.minY + bounds.maxY) / 2,
        };
    this.textEditor.close();
    const ids = this.board.insertShapes(shapes, offset);
    this.board.select(ids);
    this.setTool("select");
    const placed = this.board.selectionBounds();
    if (placed && !boxContains(vp, placed) && this.width > 0)
      this.setCamera(fitBox(placed, this.width, this.height));
    return ids;
  }

  /**
   * Formen in benannte Frames ordnen (KI-Clustern), neben bzw. an der Stelle der bisherigen
   * Auswahl. Ein Undo-Schritt; die neuen Frames werden ausgewählt.
   */
  arrangeInFrames(groups: readonly { title: string; ids: readonly string[] }[]): string[] {
    if (this.readonly) return [];
    this.textEditor.close();
    const ids = this.board.arrangeInFrames(groups);
    this.board.select(ids);
    const placed = this.board.selectionBounds();
    if (placed && !boxContains(this.viewport(), placed) && this.width > 0)
      this.setCamera(fitBox(placed, this.width, this.height));
    return ids;
  }

  /** Textbreite in Welteinheiten mit der Board-Schrift (für Importe). */
  readonly measureText = (text: string, fontSize: number): number =>
    this.renderer.measure(text, fontSize);

  /** Vorschaubild des gesamten Inhalts (null bei leerem Board). */
  renderThumbnail(width: number, height: number): HTMLCanvasElement | null {
    return renderThumbnail(
      document.createElement("canvas"),
      this.board.store,
      this.theme,
      this.contentBox(),
      width,
      height,
      this.images,
    );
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
        images: this.images,
        onImageLoad: () => this.requestRender(),
        editingId: this.editing?.id ?? null,
        editingColumn: this.editing?.column ?? null,
        resolveAuthor: this.resolveAuthor,
        editable: !this.readonly,
        addCardLabel: this.labels.addCard,
      });
      this.positionTextEditor();
      this.onFrame?.({ drawn: this.renderer.lastDrawn, ms: performance.now() - t0 });
    });
  }

  /** Welche Griffe die Auswahl hat. */
  private handlesFor(selected: readonly Shape[]): { handles: readonly Handle[]; rotate: boolean } {
    const single = selected.length === 1 ? selected[0] : undefined;
    // Mindmap-Knoten: Größe folgt dem Text, Lage dem Layout
    if (selected.some((s) => isMindNode(s))) return { handles: [], rotate: false };
    // Kanban: Größe folgt Spalten und Karten
    if (single && isKanban(single)) return { handles: [], rotate: false };
    if (single) {
      switch (single.type) {
        case "sticky":
          // Kein Drehgriff: oben sitzt der „+“-Griff für das Nachbar-Sticky
          return { handles: CORNERS, rotate: false };
        case "image":
          return { handles: CORNERS, rotate: true };
        case "text":
          return { handles: [...CORNERS, "e", "w"], rotate: true };
        case "frame":
          return { handles: HANDLES, rotate: false };
        case "connector":
          return { handles: [], rotate: false };
        default:
          return { handles: HANDLES, rotate: true };
      }
    }
    return { handles: HANDLES, rotate: !selected.some((s) => s.type === "frame") };
  }

  private overlay(): Overlay {
    const selected = this.board.selectedShapes();
    const lookup = this.board.store.lookup;
    const i = this.interaction;
    const busy = i !== null && i.kind !== "pan" && !(i.kind === "move" && !i.started);
    const single = selected.length === 1 ? selected[0] : undefined;
    const lineEnds = single?.type === "connector" && !busy ? connectorPoints(single, lookup) : null;
    const hover = this.hoverId && !busy ? (this.board.store.get(this.hoverId) ?? null) : null;
    const { handles, rotate } = this.handlesFor(selected);
    const showHandles = !this.readonly && !busy && !this.editing;
    return {
      frame:
        lineEnds || i?.kind === "create" || i?.kind === "connect"
          ? null
          : frameOf(selected, lookup),
      handles: showHandles ? handles : [],
      rotateHandle: showHandles && rotate,
      lineEnds: this.readonly ? null : lineEnds,
      selected,
      hover,
      marquee: i?.kind === "marquee" ? boxFromCorners(i.origin, i.current) : null,
      guides: this.guides,
      peers: this.peers,
      plus: showHandles ? this.plusHandles().map((p) => p.at) : [],
      kanbanMarks: showHandles ? this.kanbanMarks().map(({ at, kind }) => ({ at, kind })) : [],
      drawPreview:
        i?.kind === "draw"
          ? { points: i.points, color: "stroke", size: DRAW_SIZE, pen: i.pen }
          : null,
      badges: this.badges,
      spotlight: this.spotlightId ? (this.board.store.get(this.spotlightId) ?? null) : null,
      bind: this.binding?.target
        ? {
            target: this.binding.target,
            anchors: this.binding.anchors,
            active: this.binding.active,
          }
        : null,
    };
  }

  private updateCursor(hit?: HandleHit | null, overShape = false): void {
    const i = this.interaction;
    let cursor = "default";
    if (i?.kind === "pan") cursor = "grabbing";
    else if (this.spacePan || this.tool === "hand") cursor = "grab";
    else if (this.placing) cursor = "crosshair";
    else if (this.picker) cursor = overShape ? "pointer" : "default";
    else if (this.tool === "text") cursor = "text";
    else if (this.tool !== "select") cursor = "crosshair";
    else if (i?.kind === "resize") cursor = RESIZE_CURSORS[i.handle];
    else if (i?.kind === "rotate") cursor = "grabbing";
    else if (hit?.kind === "resize") cursor = RESIZE_CURSORS[hit.handle];
    else if (hit?.kind === "rotate") cursor = "grab";
    else if (hit?.kind === "line-end") cursor = "move";
    else if (overShape && !this.readonly) cursor = "move";
    if (this.canvas.style.cursor !== cursor) this.canvas.style.cursor = cursor;
  }

  // ---- Text bearbeiten ---------------------------------------------------------

  /** Öffnet das Text-Overlay für eine Form mit Text oder einen Frame-Namen. */
  startEditing(id: string, isNew = false, column?: string): void {
    const s = this.board.store.get(id);
    if (!s || this.readonly || !(hasText(s) || s.type === "frame" || s.type === "connector"))
      return;
    const col = column && isKanban(s) ? s.kanban.columns.find((c) => c.id === column) : undefined;
    this.textEditor.close();
    this.board.mark();
    this.editing = col ? { id, isNew, column: col.id } : { id, isNew };
    this.board.select([id]);
    const style = this.textEditorStyle(s);
    if (!style) return;
    const text = col
      ? col.name
      : s.type === "frame"
        ? s.name
        : s.type === "connector"
          ? (s.label ?? "")
          : s.text;
    const max =
      s.type === "frame"
        ? TECH_LIMITS.frameNameMaxLength
        : s.type === "connector"
          ? TECH_LIMITS.connectorLabelMaxLength
          : TECH_LIMITS.textMaxLength;
    this.textEditor.open(text, style, max, s.type === "frame" || s.type === "connector" || !!col);
    this.requestRender();
    this.emit();
  }

  stopEditing(): void {
    this.textEditor.close();
  }

  private onTextInput(text: string): void {
    const s = this.editing ? this.board.store.get(this.editing.id) : undefined;
    if (!s) return;
    const store = this.board.store;
    const column = this.editing?.column;
    if (column) {
      this.board.renameKanbanColumn(s.id, column, text);
      return;
    }
    store.transact(() => {
      if (s.type === "frame") store.update(s.id, { name: text });
      else if (s.type === "connector") store.update(s.id, { label: text === "" ? null : text });
      else if (s.type === "text") store.update(s.id, { text, ...this.textSize({ ...s, text }) });
      else if (isMindNode(s)) {
        store.update(s.id, { text });
        const root = this.board.mindRoot(s.id);
        if (root) this.board.relayoutMind(root, { override: new Map([[s.id, { text }]]) });
      } else if (hasText(s)) store.update(s.id, { text });
    });
  }

  /** Größe eines Textfelds aus seinem Inhalt (Autobreite) bzw. nur die Höhe. */
  private textSize(s: Extract<Shape, { type: "text" }>): ShapePatch {
    const probe = { ...s };
    const layout = this.renderer.textLayout(probe);
    if (!layout) return {};
    const h = Math.max(layout.height, s.fontSize * LINE_HEIGHT) + TEXT_PADDING * 2;
    if (!s.autoWidth) return { h };
    return { w: Math.max(layout.width, s.fontSize) + TEXT_PADDING * 2, h };
  }

  private finishEditing(): void {
    const editing = this.editing;
    this.editing = null;
    if (!editing) return;
    const s = this.board.store.get(editing.id);
    if (s?.type === "text" && editing.isNew && s.text.trim() === "") {
      this.board.store.transact(() => this.board.store.delete(s.id));
    }
    // Leer gebliebener neuer Mindmap-Knoten ohne Kinder verschwindet wieder
    if (
      isMindNode(s) &&
      editing.isNew &&
      s.text.trim() === "" &&
      this.board.mindDescendants(s.id).length === 0
    ) {
      const parent = s.mind.parent;
      const root = parent ? this.board.mindRoot(parent) : null;
      this.board.store.transact(() => {
        this.board.store.delete(s.id);
        if (root) this.board.relayoutMind(root, { exclude: new Set([s.id]) });
      });
      if (parent) this.board.select([parent]);
    }
    this.board.mark();
    this.requestRender();
    this.emit();
  }

  private textEditorStyle(s: Shape): TextEditorStyle | null {
    const z = this.camera.z;
    const family = this.theme.fontFamily;
    const column = this.editing?.id === s.id ? this.editing.column : undefined;
    if (column && isKanban(s)) {
      const i = s.kanban.columns.findIndex((c) => c.id === column);
      const box = headerBox(s, Math.max(0, i));
      const a = this.worldToScreen({ x: box.minX + KANBAN_PAD - 4, y: box.minY + 8 });
      const b = this.worldToScreen({ x: box.maxX - KANBAN_PAD, y: box.maxY - 8 });
      return {
        left: a.x,
        top: a.y,
        width: b.x - a.x,
        height: b.y - a.y,
        rotation: 0,
        fontSize: KANBAN_TITLE_FONT * z,
        fontFamily: family,
        fontWeight: 600,
        color: this.theme.frameTitle,
        align: "left",
        padding: [(b.y - a.y - KANBAN_TITLE_FONT * LINE_HEIGHT * z) / 2, 4, 0, 4],
        noWrap: true,
        background: this.theme.frameFill,
      };
    }
    if (s.type === "frame") {
      const p = this.worldToScreen({ x: s.x, y: s.y });
      return {
        left: p.x - 2,
        top: p.y - FRAME_TITLE_PX,
        width: Math.max(160, s.w * z),
        height: FRAME_TITLE_PX - 2,
        rotation: 0,
        fontSize: 12,
        fontFamily: family,
        fontWeight: 500,
        color: this.theme.frameTitle,
        align: "left",
        padding: [2, 2, 2, 2],
        noWrap: true,
      };
    }
    if (s.type === "connector") {
      const at = this.worldToScreen(pointOnPath(connectorPath(s, this.board.store.lookup), 0.5));
      const layout = this.renderer.textLayout(s);
      const w = Math.max(80, (layout?.width ?? 0) + 40) * z;
      const h = (LABEL_FONT_SIZE * LINE_HEIGHT + 6) * z;
      return {
        left: at.x - w / 2,
        top: at.y - h / 2,
        width: w,
        height: h,
        rotation: 0,
        fontSize: LABEL_FONT_SIZE * z,
        fontFamily: family,
        color: this.theme.palette[s.stroke],
        align: "center",
        padding: [3 * z, 6 * z, 0, 6 * z],
        noWrap: true,
        background: this.theme.background,
      };
    }
    if (!hasText(s)) return null;
    const c = this.worldToScreen(shapeCenter(s));
    const box = {
      left: c.x - (s.w * z) / 2,
      top: c.y - (s.h * z) / 2,
      width: s.w * z,
      height: s.h * z,
    };
    const layout = this.renderer.textLayout(s);
    if (s.type === "text") {
      const pad = TEXT_PADDING * z;
      return {
        ...box,
        rotation: s.rotation,
        fontSize: s.fontSize * z,
        fontFamily: family,
        color: this.theme.palette[s.color],
        align: "left",
        padding: [pad, pad, pad, pad],
        noWrap: s.autoWidth,
      };
    }
    const fontSize = s.type === "sticky" ? (layout?.fontSize ?? 16) : s.fontSize;
    const pad = (s.type === "sticky" ? s.w * STICKY_PADDING : SHAPE_TEXT_PADDING) * z;
    const textH = (layout?.height ?? fontSize * LINE_HEIGHT) * z;
    const top = Math.max(pad, (box.height - textH) / 2);
    return {
      ...box,
      rotation: s.rotation,
      fontSize: fontSize * z,
      fontFamily: family,
      color: s.type === "sticky" ? this.theme.stickyText : this.theme.palette.stroke,
      align: "center",
      padding: [top, pad, 0, pad],
      noWrap: false,
    };
  }

  private positionTextEditor(): void {
    if (!this.editing || !this.textEditor.isOpen) return;
    const s = this.board.store.get(this.editing.id);
    const style = s ? this.textEditorStyle(s) : null;
    if (style) this.textEditor.position(style);
  }

  // ---- Eingabe ---------------------------------------------------------------

  private screenPoint(e: PointerEvent | WheelEvent | MouseEvent): Vec {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private hitHandle(screen: Vec): HandleHit | null {
    if (this.readonly) return null;
    const selected = this.board.selectedShapes();
    const single = selected.length === 1 ? selected[0] : undefined;
    if (single?.type === "connector") {
      const [a, b] = connectorPoints(single, this.board.store.lookup);
      if (dist(this.worldToScreen(b), screen) <= HANDLE_HIT)
        return { kind: "line-end", end: "end" };
      if (dist(this.worldToScreen(a), screen) <= HANDLE_HIT)
        return { kind: "line-end", end: "start" };
      return null;
    }
    const frame = frameOf(selected, this.board.store.lookup);
    if (!frame) return null;
    const { handles, rotate } = this.handlesFor(selected);
    if (rotate) {
      const rot = this.worldToScreen(
        rotateHandlePosition(frame, ROTATE_HANDLE_OFFSET / this.camera.z),
      );
      if (dist(rot, screen) <= HANDLE_HIT) return { kind: "rotate" };
    }
    const small = Math.min(frame.w, frame.h) * this.camera.z < HANDLE_SIZE * 4;
    for (const handle of handles) {
      if (small && handle.length === 1) continue;
      const p = this.worldToScreen(handlePosition(frame, handle));
      if (Math.abs(p.x - screen.x) <= HANDLE_HIT && Math.abs(p.y - screen.y) <= HANDLE_HIT) {
        return { kind: "resize", handle };
      }
    }
    return null;
  }

  /**
   * Andock-Ziel unter dem Weltpunkt: oberste Form (keine Konnektoren, Striche, Frames), deren
   * Rahmen den Punkt enthält. Nah an einer Kantenmitte → fester Anker, sonst „schwebend“.
   */
  private findBinding(world: Vec, exclude: string): Binding {
    const z = this.camera.z;
    const margin = HIT_TOLERANCE_PX / z;
    const candidates = this.board.store
      .search({
        minX: world.x - margin,
        minY: world.y - margin,
        maxX: world.x + margin,
        maxY: world.y + margin,
      })
      .filter(
        (s) =>
          s.id !== exclude && s.type !== "connector" && s.type !== "draw" && s.type !== "frame",
      );
    for (let i = candidates.length - 1; i >= 0; i--) {
      const target = candidates[i]!;
      const l = toLocal(target, world);
      if (l.x < -margin || l.y < -margin || l.x > target.w + margin || l.y > target.h + margin)
        continue;
      const anchors = ANCHORS.map(([ax, ay]) => anchorPoint(target, ax, ay));
      let best = -1;
      let bestDist = ANCHOR_SNAP_PX / z;
      anchors.forEach((a, k) => {
        const d = dist(a, world);
        if (d <= bestDist) {
          best = k;
          bestDist = d;
        }
      });
      const [ax, ay] = best >= 0 ? ANCHORS[best]! : [0.5, 0.5];
      const at = best >= 0 ? anchors[best]! : shapeCenter(target);
      return {
        end: { shapeId: target.id, ax, ay, float: best < 0, x: at.x, y: at.y },
        target,
        anchors,
        active: best >= 0 ? anchors[best]! : null,
      };
    }
    return { end: { x: world.x, y: world.y }, target: null, anchors: [], active: null };
  }

  private readonly onPointerDown = (e: PointerEvent) => {
    this.onUserInput?.();
    if (this.textEditor.isOpen) this.textEditor.close();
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
      this.interaction = { kind: "pan", last: screen };
      this.updateCursor();
      return;
    }
    if (e.button !== 0) return;

    const world = this.screenToWorld(screen);
    if (this.placing) {
      const place = this.placing;
      const hit =
        this.board.store.hitTest(world, this.camera.z, (s) => s.type !== "frame") ??
        this.board.store.hitTest(world, this.camera.z);
      place({ world, shapeId: hit?.id ?? null });
      return;
    }
    if (this.picker) {
      const picker = this.picker;
      const hit = this.board.store.hitTest(world, this.camera.z, picker.accepts);
      if (hit) picker.pick(hit.id, e.altKey);
      // Sonst verschieben wie mit der Hand – Auswählen und Bearbeiten ruhen
      else this.interaction = { kind: "pan", last: screen };
      return;
    }
    if (this.readonly || this.tool === "select") {
      this.startSelect(screen, world, e.shiftKey);
      // „+“-Griff oder „+ Karte“ hat ein Eingabefeld geöffnet: Fokus nicht wieder verlieren
      if (this.editing) e.preventDefault();
      return;
    }
    const at = this.gridSnap ? snapToGrid(world) : world;
    switch (this.tool) {
      case "rect":
      case "ellipse":
      case "diamond":
      case "frame":
        this.startCreate(this.tool, at, screen);
        return;
      case "sticky":
      case "text":
      case "mindmap":
        // Kein mousedown hinterher – sonst nimmt der Browser dem neuen Eingabefeld den Fokus.
        e.preventDefault();
        if (this.tool === "sticky") this.createSticky(at);
        else if (this.tool === "text") this.createText(at);
        else this.createMindmap(at);
        return;
      case "connector":
        this.startConnect(world, screen);
        return;
      case "kanban":
        this.board.createKanban(at, this.labels.kanbanColumns, this.labels.kanban);
        this.setTool("select");
        return;
      case "draw":
        this.interaction = {
          kind: "draw",
          points: [[world.x, world.y, e.pressure || 0.5]],
          pen: e.pointerType === "pen",
        };
        this.requestRender();
        this.emit();
        return;
      case "eraser":
        this.board.mark();
        this.interaction = { kind: "erase", erased: new Set() };
        this.eraseAt(world);
        return;
    }
  };

  private startCreate(
    type: "rect" | "ellipse" | "diamond" | "frame",
    origin: Vec,
    screen: Vec,
  ): void {
    this.board.mark();
    const base = { x: origin.x, y: origin.y, w: 0, h: 0, rotation: 0 };
    const id =
      type === "frame"
        ? this.board.createShape({
            ...base,
            type,
            name: `${this.labels.frame} ${this.board.store.allFrames().length + 1}`,
          })
        : this.board.createShape({
            ...base,
            type,
            fill: "fill",
            stroke: "stroke",
            strokeWidth: DEFAULT_STROKE_WIDTH,
            text: "",
            fontSize: DEFAULT_FONT_SIZE,
          });
    this.board.clearSelection();
    this.interaction = { kind: "create", id, type, origin, screenOrigin: screen };
    this.emit();
  }

  private createSticky(at: Vec): void {
    const frame = this.board.store.frameAt(at);
    if (isKanban(frame)) {
      this.setTool("select");
      this.addKanbanCard(frame.id, frame.kanban.columns[columnIndexAt(frame, at.x)]!.id, at.y);
      return;
    }
    this.board.mark();
    const id = this.board.createShape({
      type: "sticky",
      x: at.x - STICKY_SIZE / 2,
      y: at.y - STICKY_SIZE / 2,
      w: STICKY_SIZE,
      h: STICKY_SIZE,
      rotation: 0,
      color: this.stickyColor,
      text: "",
      ...(this.authorId ? { authorId: this.authorId } : {}),
    });
    this.board.reparent([id]);
    this.setTool("select");
    this.startEditing(id);
  }

  private createMindmap(at: Vec): void {
    const id = this.board.createMindRoot(at);
    this.setTool("select");
    this.startEditing(id, true);
  }

  private createText(at: Vec): void {
    this.board.mark();
    const h = TEXT_FONT_SIZE * LINE_HEIGHT + TEXT_PADDING * 2;
    const id = this.board.createShape({
      type: "text",
      x: at.x,
      y: at.y - h / 2,
      w: TEXT_FONT_SIZE + TEXT_PADDING * 2,
      h,
      rotation: 0,
      text: "",
      fontSize: TEXT_FONT_SIZE,
      color: "stroke",
      autoWidth: true,
    });
    this.board.reparent([id]);
    this.setTool("select");
    this.startEditing(id, true);
  }

  private startConnect(world: Vec, screen: Vec): void {
    this.board.mark();
    const start = this.findBinding(world, "");
    const id = this.board.createShape({
      type: "connector",
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      rotation: 0,
      start: start.end,
      end: { x: world.x, y: world.y },
      stroke: "stroke",
      strokeWidth: DEFAULT_STROKE_WIDTH,
      startHead: "none",
      endHead: "arrow",
    });
    this.board.clearSelection();
    this.interaction = { kind: "connect", id, screenOrigin: screen };
    this.emit();
  }

  private eraseAt(world: Vec): void {
    const i = this.interaction;
    if (i?.kind !== "erase") return;
    const hit = this.board.store.hitTest(world, this.camera.z, (s) => s.type === "draw");
    if (!hit || i.erased.has(hit.id)) return;
    i.erased.add(hit.id);
    this.board.store.transact(() => this.board.store.delete(hit.id));
  }

  private startSelect(screen: Vec, world: Vec, shift: boolean): void {
    const plus = this.plusHandles().find((p) => dist(this.worldToScreen(p.at), screen) <= PLUS_HIT);
    if (plus) {
      plus.run();
      return;
    }
    const mark = this.kanbanMarks().find((m) => dist(this.worldToScreen(m.at), screen) <= PLUS_HIT);
    if (mark) {
      mark.run();
      return;
    }
    const footer = this.kanbanFooterAt(world);
    if (footer && !this.board.store.hitTest(world, this.camera.z, (s) => s.type !== "frame")) {
      this.addKanbanCard(footer.kanbanId, footer.column);
      return;
    }
    const handle = this.hitHandle(screen);
    const selected = this.board.selectedShapes();
    const lookup = this.board.store.lookup;
    if (handle) {
      this.board.mark();
      if (handle.kind === "line-end" && selected[0]) {
        this.interaction = { kind: "line-end", end: handle.end, id: selected[0].id };
      } else if (handle.kind === "rotate") {
        const frame = frameOf(selected, lookup);
        if (!frame) return;
        this.interaction = {
          kind: "rotate",
          center: frame.center,
          startAngle: Math.atan2(world.y - frame.center.y, world.x - frame.center.x),
          starts: selected,
        };
      } else if (handle.kind === "resize") {
        const frame = frameOf(selected, lookup);
        if (!frame) return;
        const single = selected.length === 1 ? selected[0] : undefined;
        const keepAspect = single?.type === "sticky" || single?.type === "image";
        this.interaction = {
          kind: "resize",
          handle: handle.handle,
          frame,
          starts: selected,
          keepAspect,
        };
      }
      this.updateCursor();
      this.requestRender();
      this.emit();
      return;
    }

    const hit = this.board.store.hitTest(world, this.camera.z);
    if (!hit) {
      const base = shift ? this.board.getSelection() : [];
      if (!shift) this.board.clearSelection();
      this.interaction = { kind: "marquee", origin: world, current: world, base };
      this.emit();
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

    const ids = this.board.withChildren(this.board.getSelection());
    const starts = ids.map((id) => this.board.store.get(id)).filter((s): s is Shape => !!s);
    const moving = new Set(ids);
    const candidates = this.board.store
      .search(this.viewport())
      .filter((s) => !moving.has(s.id) && s.type !== "connector")
      .map((s) => outlineBox([s], lookup))
      .filter((b): b is Box => b !== null);
    const snapShapes = starts.filter((s) => s.type !== "connector");
    this.interaction = {
      kind: "move",
      screenOrigin: screen,
      origin: world,
      started: false,
      ids,
      starts,
      startBox:
        outlineBox(snapShapes.length ? snapShapes : starts, lookup) ?? shapeBounds(hit, lookup),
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
    if (this.onPresence) {
      this.cursorWorld = this.screenToWorld(screen);
      this.emitPresence();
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
        return;
      }
      case "connect":
      case "line-end": {
        const c = store.get(i.id);
        if (c?.type !== "connector") return;
        const which = i.kind === "connect" ? "end" : i.end;
        let p = world;
        if (e.shiftKey) {
          const [a, b] = connectorPoints(c, store.lookup);
          p = snap45(which === "end" ? a : b, world);
        }
        this.binding = this.findBinding(p, c.id);
        // Nicht beide Enden an dieselbe Form
        const other = which === "end" ? c.start : c.end;
        if (this.binding.target && isBound(other) && other.shapeId === this.binding.target.id) {
          this.binding = { end: { x: p.x, y: p.y }, target: null, anchors: [], active: null };
        }
        const end = this.binding.end;
        store.transact(() => store.update(c.id, which === "end" ? { end } : { start: end }));
        return;
      }
      case "draw": {
        const events = e.getCoalescedEvents?.() ?? [e];
        for (const ev of events.length ? events : [e]) {
          if (i.points.length >= TECH_LIMITS.drawMaxPoints) break;
          const w = this.screenToWorld(this.screenPoint(ev));
          i.points.push([w.x, w.y, ev.pressure || 0.5]);
        }
        this.requestRender();
        return;
      }
      case "erase":
        this.eraseAt(world);
        return;
      case "move": {
        if (!i.started) {
          if (dist(screen, i.screenOrigin) < DRAG_THRESHOLD) return;
          i.started = true;
          this.board.mark();
          this.hoverId = null;
          this.emit();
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
          for (const s of i.starts)
            store.update(s.id, translatePatch(s, dx + snap.dx, dy + snap.dy));
        });
        return;
      }
      case "resize": {
        const keepAspect = i.keepAspect || e.shiftKey;
        const single = i.starts.length === 1 ? i.starts[0] : undefined;
        const patches = single
          ? new Map([[single.id, this.resizeOne(single, i.handle, world, keepAspect)]])
          : resizeGroup(i.starts, i.frame, i.handle, world, keepAspect);
        store.transact(() => patches.forEach((patch, id) => store.update(id, patch)));
        return;
      }
      case "rotate": {
        const patches = rotateShapes(i.starts, i.center, i.startAngle, world, e.shiftKey);
        store.transact(() => patches.forEach((patch, id) => store.update(id, patch)));
        return;
      }
      case "marquee": {
        i.current = world;
        const box = boxFromCorners(i.origin, world);
        const inside = store
          .search(box)
          .filter((s) => boxContains(box, shapeBounds(s, store.lookup)))
          .map((s) => s.id);
        this.board.select([...i.base, ...inside]);
        this.requestRender();
        return;
      }
    }
  };

  /** Skalieren einer Form; Textfelder skalieren an den Ecken die Schrift, an den Seiten die Breite. */
  private resizeOne(start: Shape, handle: Handle, world: Vec, keepAspect: boolean): ShapePatch {
    if (start.type !== "text") return resizeSingle(start, handle, world, keepAspect);
    const corner = handle.length === 2;
    const patch = resizeSingle(start, handle, world, corner);
    if (corner) {
      const fontSize = Math.max(4, start.fontSize * ((patch.w ?? start.w) / Math.max(start.w, 1)));
      return {
        ...patch,
        fontSize,
        ...this.textSize({ ...start, fontSize, w: patch.w ?? start.w }),
      };
    }
    const w = Math.max(patch.w ?? start.w, start.fontSize);
    const size = this.textSize({ ...start, autoWidth: false, w });
    return { ...patch, w, autoWidth: false, ...size };
  }

  private updateHover(screen: Vec): void {
    if (this.picker && !this.spacePan) {
      const hit = this.board.store.hitTest(
        this.screenToWorld(screen),
        this.camera.z,
        this.picker.accepts,
      );
      if ((hit?.id ?? null) !== this.hoverId) {
        this.hoverId = hit?.id ?? null;
        this.requestRender();
      }
      this.updateCursor(null, hit !== null);
      return;
    }
    if (this.tool !== "select" || this.spacePan) {
      if (this.hoverId) {
        this.hoverId = null;
        this.requestRender();
      }
      this.updateCursor();
      return;
    }
    const handle = this.hitHandle(screen);
    const hit = handle ? null : this.board.store.hitTest(this.screenToWorld(screen), this.camera.z);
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
    this.binding = null;
    const screen = this.screenPoint(e);

    switch (i.kind) {
      case "create":
        this.finishCreate(i, screen);
        break;
      case "connect": {
        const c = this.board.store.get(i.id);
        const [a, b] = c?.type === "connector" ? connectorPoints(c, this.board.store.lookup) : [];
        const tiny =
          !a || !b || dist(this.worldToScreen(a), this.worldToScreen(b)) < DRAG_THRESHOLD * 3;
        if (tiny) this.board.store.transact(() => this.board.store.delete(i.id));
        else {
          this.board.select([i.id]);
          this.setTool("select");
        }
        break;
      }
      case "draw":
        this.finishDraw(i);
        break;
      case "move":
        if (i.started) {
          this.board.reparent(i.ids);
          this.board.settleKanbanCards(i.ids, new Map(i.starts.map((s) => [s.id, s.parentId])));
          this.snapMindNodes(i.ids);
        } else if (i.selectOnlyOnClick) this.board.select([i.selectOnlyOnClick]);
        break;
      case "resize": {
        const frame = i.starts.length === 1 && i.starts[0]?.type === "frame" ? i.starts[0] : null;
        if (frame) {
          this.board.adoptInto(frame.id);
          this.board.reparent(this.board.store.childrenOf(frame.id).map((s) => s.id));
        }
        break;
      }
    }
    if (i.kind !== "pan" && i.kind !== "marquee") this.board.mark();
    this.updateCursor();
    this.requestRender();
    this.emit();
  };

  private readonly onPointerLeave = () => {
    if (this.cursorWorld) {
      this.cursorWorld = null;
      this.emitPresence();
    }
    if (!this.interaction && this.hoverId) {
      this.hoverId = null;
      this.requestRender();
    }
  };

  private readonly onDoubleClick = (e: MouseEvent) => {
    if (this.readonly || this.picker || this.tool !== "select") return;
    const world = this.screenToWorld(this.screenPoint(e));
    const hit = this.board.store.hitTest(world, this.camera.z);
    // Kanban: Doppelklick auf den Spaltenkopf benennt die Spalte um
    const frame = !hit || hit.type === "frame" ? this.board.store.frameAt(world) : null;
    if (isKanban(frame)) {
      const i = columnIndexAt(frame, world.x);
      if (inBox(headerBox(frame, i), world)) {
        this.startEditing(frame.id, false, frame.kanban.columns[i]!.id);
        return;
      }
    }
    // Frame: Titel umbenennen; Doppelklick in die Fläche legt wie auf dem leeren Board ein Sticky an
    const onFrameBody = hit?.type === "frame" && world.y >= hit.y;
    if (hit && !onFrameBody && (hasText(hit) || hit.type === "frame" || hit.type === "connector"))
      this.startEditing(hit.id);
    else if (!hit || onFrameBody) this.createSticky(this.gridSnap ? snapToGrid(world) : world);
  };

  /** Verschobene Äste springen ins Layout zurück; eine verschobene Wurzel nimmt ihren Baum mit. */
  private snapMindNodes(ids: readonly string[]): void {
    const roots = new Set<string>();
    for (const id of ids) {
      const s = this.board.store.get(id);
      if (!isMindNode(s) || !s.mind.parent) continue;
      const root = this.board.mindRoot(id);
      if (root && root !== id) roots.add(root);
    }
    for (const root of roots) this.board.relayoutMind(root);
  }

  private finishCreate(i: Extract<Interaction, { kind: "create" }>, screen: Vec): void {
    const store = this.board.store;
    if (dist(screen, i.screenOrigin) < DRAG_THRESHOLD) {
      // Klick ohne Ziehen: Standardgröße, mittig unter dem Zeiger
      const size = i.type === "frame" ? DEFAULT_FRAME : { w: DEFAULT_SIZE, h: DEFAULT_SIZE };
      store.transact(() =>
        store.update(i.id, {
          x: i.origin.x - size.w / 2,
          y: i.origin.y - size.h / 2,
          w: size.w,
          h: size.h,
        }),
      );
    }
    if (i.type === "frame") this.board.adoptInto(i.id);
    else this.board.reparent([i.id]);
    this.board.select([i.id]);
    this.setTool("select");
  }

  private finishDraw(i: Extract<Interaction, { kind: "draw" }>): void {
    if (i.points.length === 0) return;
    const box = boxFromPoints(i.points.map(([x, y]) => ({ x, y })));
    const id = this.board.createShape({
      type: "draw",
      x: box.minX,
      y: box.minY,
      w: Math.max(box.maxX - box.minX, 1),
      h: Math.max(box.maxY - box.minY, 1),
      rotation: 0,
      points: i.points.map(([x, y, p]): DrawPoint => [x - box.minX, y - box.minY, p]),
      color: "stroke",
      size: DRAW_SIZE,
      pen: i.pen,
    });
    this.board.reparent([id]);
  }

  private cancelInteraction(): void {
    const i = this.interaction;
    this.interaction = null;
    this.guides = [];
    this.binding = null;
    if (i?.kind === "create" || i?.kind === "connect") {
      this.board.store.transact(() => this.board.store.delete(i.id));
    }
    this.board.mark();
    this.requestRender();
    this.emit();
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
    this.onUserInput?.();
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
