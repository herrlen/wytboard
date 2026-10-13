import * as Y from "yjs";
import { unionBoxes } from "./geometry/box.js";
import { shapeBounds } from "./geometry/shape.js";
import type { Shape } from "./model/shape.js";
import { ShapeStore } from "./model/store.js";
import { renderThumbnail } from "./renderer/renderer.js";
import type { CanvasTheme } from "./theme.js";

export {
  Editor,
  TOOLS,
  type Badge,
  type EditorLabels,
  type EditorOptions,
  type Picker,
  type EditorState,
  type ToolId,
} from "./editor.js";
export {
  Board,
  NEIGHBOR_DIRECTIONS,
  PASTE_OFFSET,
  neighborPosition,
  type BoardState,
  type NeighborDirection,
} from "./board.js";
export {
  frameEntries,
  framesInOrder,
  framesInReadingOrder,
  reorderFrames,
  type FrameEntry,
} from "./frames.js";
export {
  KANBAN_CARD_H,
  KANBAN_CARD_W,
  KANBAN_COLUMN_W,
  KANBAN_HEADER,
  layoutKanban,
  type KanbanCardInfo,
} from "./kanban.js";
export {
  MIND_BRANCH_COLORS,
  MIND_NODE_FONT,
  MIND_ROOT_FONT,
  layoutMindmap,
  mindNodeSize,
  type MindNodeInfo,
} from "./mindmap.js";
export { createBenchShapes } from "./bench.js";
export {
  EXPORT_PADDING,
  exportBox,
  exportSize,
  imageIdsIn,
  renderRaster,
  renderSvg,
} from "./export/render.js";
export { buildPdf, pageSize, PDF_MAX_SIDE, type PdfPage } from "./export/pdf.js";
export { escapeXml } from "./export/svg-context.js";
export { MAX_ZOOM, MIN_ZOOM, type Camera } from "./camera.js";
export type { Box } from "./geometry/box.js";
export type { Vec } from "./geometry/vec.js";
export {
  ARROW_HEADS,
  PALETTE_COLORS,
  ROUTES,
  SHAPE_TYPES,
  STICKY_COLORS,
  isBound,
  isGeo,
  isKanban,
  isMindNode,
  shapeSchema,
  type ArrowHead,
  type ConnectorShape,
  type FrameShape,
  type GeoShape,
  type KanbanColumn,
  type MindLink,
  type NewShape,
  type PaletteColor,
  type Route,
  type Shape,
  type ShapeType,
  type StickyColor,
} from "./model/shape.js";
export { LOCAL_ORIGIN, SHAPES_KEY } from "./model/store.js";
export type { CanvasTheme, ImageProvider } from "./theme.js";
export {
  cameraForView,
  viewOfCamera,
  type LocalPresence,
  type PeerPresence,
  type ViewCenter,
} from "./presence.js";

/** Board-Dokument; mit `state` (gespeicherter Yjs-Stand) vorbefüllt. */
export function createBoardDoc(state?: Uint8Array): Y.Doc {
  const doc = new Y.Doc();
  // Herkunft „load“: kein lokaler Undo-Schritt, Inhalte werden mit Zod geprüft
  if (state && state.byteLength > 0) Y.applyUpdate(doc, state, "load");
  return doc;
}

/** Änderungen seit `since` (Zustandsvektor) – für inkrementelles Speichern. */
export function encodeChanges(doc: Y.Doc, since?: Uint8Array): Uint8Array {
  return Y.encodeStateAsUpdate(doc, since);
}

/** Formen eines gespeicherten Stands (z. B. einer Version), geprüft und in Zeichenreihenfolge. */
export function shapesFromState(state: Uint8Array): Shape[] {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, state, "load");
    const store = new ShapeStore(doc);
    const shapes = [...store.sorted()];
    store.destroy();
    return shapes;
  } finally {
    doc.destroy();
  }
}

export function stateVector(doc: Y.Doc): Uint8Array {
  return Y.encodeStateVector(doc);
}

/**
 * Vorschau fertiger Formen (z. B. einer Vorlage) auf ein Canvas, eingepasst in width × height
 * CSS-Pixel mit `scale` (Pixeldichte). Gibt false zurück, wenn es nichts zu zeichnen gibt.
 */
export function renderShapesPreview(
  canvas: HTMLCanvasElement,
  shapes: readonly Shape[],
  theme: CanvasTheme,
  width: number,
  height: number,
  scale = 1,
): boolean {
  const doc = new Y.Doc();
  const store = new ShapeStore(doc);
  try {
    store.transact(() => {
      for (const s of shapes) store.put(s);
    });
    const content = unionBoxes(store.sorted().map((s) => shapeBounds(s, store.lookup)));
    const drawn = renderThumbnail(
      canvas,
      store,
      theme,
      content,
      Math.round(width * scale),
      Math.round(height * scale),
    );
    return drawn !== null;
  } finally {
    store.destroy();
    doc.destroy();
  }
}
