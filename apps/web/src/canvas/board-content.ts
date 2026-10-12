import { Board, createBoardDoc, encodeChanges } from "@wytboard/canvas";
import { findTemplate } from "@wytboard/templates";

/*
 * Serverseitige Board-Inhalte (Vorlagen, Kopien). Läuft nur auf dem Server, nutzt aber die
 * Engine – deshalb liegt es hier (CLAUDE.md, Regel 4). Die Engine braucht dafür kein DOM.
 */

function withBoard(state: Uint8Array | undefined, fn: (board: Board) => void): Uint8Array {
  const doc = createBoardDoc(state);
  const board = new Board(doc);
  try {
    fn(board);
    return encodeChanges(doc);
  } finally {
    board.destroy();
    doc.destroy();
  }
}

/** Yjs-Stand eines neuen Boards aus einer Startvorlage; null bei unbekannter Vorlage. */
export function templateDocument(slug: string): Uint8Array | null {
  const template = findTemplate(slug);
  if (!template) return null;
  return withBoard(undefined, (board) => board.insertShapes(template.build()));
}

/** Leeres Board-Dokument. */
export function emptyDocument(): Uint8Array {
  return withBoard(undefined, () => {});
}

/**
 * Kopie eines gespeicherten Stands mit neuen Bild-IDs (Bilder gehören immer genau einem Board,
 * sonst greift die Rechteprüfung beim Ausliefern nicht). Bilder ohne neue ID bleiben unverändert.
 */
export function copyDocument(state: Uint8Array, assetIds: ReadonlyMap<string, string>): Uint8Array {
  return withBoard(state, (board) => {
    const { store } = board;
    store.transact(() => {
      for (const s of store.sorted()) {
        const next = s.type === "image" ? assetIds.get(s.assetId) : undefined;
        if (next) store.update(s.id, { assetId: next });
      }
    });
  });
}
