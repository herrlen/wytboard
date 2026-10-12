import * as Y from "yjs";

export { Editor, TOOLS, type EditorOptions, type EditorState, type ToolId } from "./editor.js";
export { Board, PASTE_OFFSET, type BoardState } from "./board.js";
export { createBenchShapes } from "./bench.js";
export { MAX_ZOOM, MIN_ZOOM, type Camera } from "./camera.js";
export type { Box } from "./geometry/box.js";
export type { Vec } from "./geometry/vec.js";
export {
  ARROW_HEADS,
  PALETTE_COLORS,
  SHAPE_TYPES,
  STICKY_COLORS,
  shapeSchema,
  type ArrowHead,
  type ConnectorShape,
  type NewShape,
  type PaletteColor,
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

export function stateVector(doc: Y.Doc): Uint8Array {
  return Y.encodeStateVector(doc);
}
