import * as Y from "yjs";

export { Editor, TOOLS, type EditorOptions, type EditorState, type ToolId } from "./editor.js";
export { Board, PASTE_OFFSET, type BoardState } from "./board.js";
export { createBenchShapes } from "./bench.js";
export { MAX_ZOOM, MIN_ZOOM, type Camera } from "./camera.js";
export type { Box } from "./geometry/box.js";
export type { Vec } from "./geometry/vec.js";
export {
  PALETTE_COLORS,
  SHAPE_TYPES,
  shapeSchema,
  type PaletteColor,
  type Shape,
  type ShapeType,
} from "./model/shape.js";
export { LOCAL_ORIGIN, SHAPES_KEY } from "./model/store.js";
export type { CanvasTheme } from "./theme.js";

/** Leeres Board-Dokument. Ab Sprint 2b/3 kommt der Inhalt aus Persistenz bzw. Sync. */
export function createBoardDoc(): Y.Doc {
  return new Y.Doc();
}
