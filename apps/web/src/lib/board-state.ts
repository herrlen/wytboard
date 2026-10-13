import * as Y from "yjs";

/** Formen in einem gespeicherten Yjs-Stand (für Versionen). */
export function countShapes(state: Uint8Array): number {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, state);
    return doc.getMap("shapes").size;
  } catch {
    return 0;
  } finally {
    doc.destroy();
  }
}
