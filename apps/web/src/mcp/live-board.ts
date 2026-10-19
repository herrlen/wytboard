import { TECH_LIMITS } from "@wytboard/shared";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";

/*
 * Verbindung der Web-App zum Sync-Server für MCP-Werkzeuge (ADR-008). Gleiches Protokoll wie der
 * Browser (apps/web/src/canvas/sync-provider.ts): Ticket mit der Rolle der handelnden Person,
 * Sync-Schritt 1/2, Updates. So gilt für Claude genau das, was im Editor gilt – Rechte und
 * Workshop-Sperre prüft der Sync-Server selbst, Größengrenzen auch, und offene Editoren sehen die
 * Änderung sofort. Nach jedem Werkzeug wird die Verbindung wieder geschlossen.
 */

const MESSAGE_SYNC = 0;
/** Herkunft fremder Updates (vom Server) – sie werden nicht zurückgeschickt */
const REMOTE = Symbol("remote");

/** Schließcodes des Sync-Servers (apps/sync/src/server.ts) */
const CLOSE_FORBIDDEN = 4403;
const CLOSE_TOO_LARGE = 4413;

export type LiveBoardErrorCode = "unreachable" | "forbidden" | "too_large" | "rejected" | "timeout";

export class LiveBoardError extends Error {
  constructor(readonly code: LiveBoardErrorCode) {
    super(`live board: ${code}`);
    this.name = "LiveBoardError";
  }
}

export interface LiveBoard {
  readonly doc: Y.Doc;
  /**
   * Änderung lokal ausführen, an den Sync-Server schicken und abwarten, bis der Server sie
   * übernommen hat. `change` liefert die IDs neuer Formen, an denen der Abgleich das prüft.
   */
  write(change: (doc: Y.Doc) => string[] | null): Promise<string[] | null>;
  close(): void;
}

function syncMessage(write: (encoder: encoding.Encoder) => void): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, MESSAGE_SYNC);
  write(encoder);
  return encoding.toUint8Array(encoder);
}

/**
 * Verbindet und wartet, bis der Stand vollständig da ist (Sync-Schritt 2 vom Server).
 * `url` ist die Basis des Sync-Servers (ws:// bzw. wss://), `ticket` ein frisches Sync-Ticket.
 */
export async function openLiveBoard(options: {
  url: string;
  boardId: string;
  ticket: string;
  timeoutMs?: number;
}): Promise<LiveBoard> {
  const timeoutMs = options.timeoutMs ?? TECH_LIMITS.mcpSyncTimeoutMs;
  const doc = new Y.Doc();
  const target = new URL(`/boards/${options.boardId}`, options.url);
  target.searchParams.set("ticket", options.ticket);
  const socket = new WebSocket(target);
  socket.binaryType = "arraybuffer";

  let closeCode: number | null = null;
  /** Wartet auf den nächsten Sync-Schritt 2 (Antwort auf unseren Schritt 1) */
  let onStep2: ((update: Uint8Array) => void) | null = null;
  const closed = new Set<(code: number) => void>();

  socket.addEventListener("message", (event) => {
    if (!(event.data instanceof ArrayBuffer)) return;
    const decoder = decoding.createDecoder(new Uint8Array(event.data));
    if (decoding.readVarUint(decoder) !== MESSAGE_SYNC) return; // Cursor, Sitzung: egal
    const syncType = decoding.readVarUint(decoder);
    if (syncType === syncProtocol.messageYjsSyncStep1) {
      // Der Server fragt nach unserem Stand – mitschicken, was er nicht hat (bei uns: nichts)
      const sv = decoding.readVarUint8Array(decoder);
      send(syncMessage((e) => syncProtocol.writeSyncStep2(e, doc, sv)));
      return;
    }
    const update = decoding.readVarUint8Array(decoder);
    Y.applyUpdate(doc, update, REMOTE);
    if (syncType === syncProtocol.messageYjsSyncStep2 && onStep2) {
      const resolve = onStep2;
      onStep2 = null;
      resolve(update);
    }
  });
  socket.addEventListener("close", (event) => {
    closeCode = event.code;
    for (const fn of closed) fn(event.code);
  });

  function send(message: Uint8Array) {
    if (socket.readyState === WebSocket.OPEN) socket.send(message as Uint8Array<ArrayBuffer>);
  }

  function close() {
    if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
      socket.close(1000, "done");
    }
    doc.destroy();
  }

  /** Nächster Sync-Schritt 2 nach `request`, Abbruch bei Schließen oder Zeitüberschreitung. */
  function step2After(request: Uint8Array): Promise<Uint8Array> {
    return new Promise<Uint8Array>((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(new LiveBoardError("timeout"));
      }, timeoutMs);
      const onClose = (code: number) => {
        cleanup();
        reject(
          new LiveBoardError(
            code === CLOSE_TOO_LARGE
              ? "too_large"
              : code === CLOSE_FORBIDDEN
                ? "forbidden"
                : "unreachable",
          ),
        );
      };
      const cleanup = () => {
        clearTimeout(timer);
        closed.delete(onClose);
        onStep2 = null;
      };
      if (closeCode !== null) return onClose(closeCode);
      closed.add(onClose);
      onStep2 = (update) => {
        cleanup();
        resolve(update);
      };
      send(request);
    });
  }

  // Verbinden und den vollständigen Stand holen
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new LiveBoardError("timeout")), timeoutMs);
      socket.addEventListener("open", () => {
        clearTimeout(timer);
        resolve();
      });
      socket.addEventListener("error", () => {
        clearTimeout(timer);
        reject(new LiveBoardError("unreachable"));
      });
      socket.addEventListener("close", (event) => {
        clearTimeout(timer);
        reject(new LiveBoardError(event.code === CLOSE_FORBIDDEN ? "forbidden" : "unreachable"));
      });
    });
    await step2After(syncMessage((e) => syncProtocol.writeSyncStep1(e, doc)));
  } catch (error) {
    close();
    throw error;
  }

  return {
    doc,
    async write(change) {
      const before = Y.encodeStateVector(doc);
      const beforeState = Y.encodeStateAsUpdate(doc);
      const local: Uint8Array[] = [];
      const collect = (update: Uint8Array, origin: unknown) => {
        if (origin !== REMOTE) local.push(update);
      };
      doc.on("update", collect);
      let ids: string[] | null;
      try {
        ids = change(doc);
      } finally {
        doc.off("update", collect);
      }
      if (ids === null || local.length === 0) return ids;
      const update = Y.mergeUpdates(local);
      // Grenzen wie im Editor, vor dem Senden: einzelne Änderung und ganzer Stand
      if (
        update.byteLength > TECH_LIMITS.boardUpdateMaxBytes ||
        beforeState.byteLength + update.byteLength > TECH_LIMITS.boardDocumentMaxBytes
      ) {
        throw new LiveBoardError("too_large");
      }
      send(syncMessage((e) => syncProtocol.writeUpdate(e, update)));
      // Abgleich: alles seit dem Stand vor der Änderung vom Server holen. Hat er unser Update
      // verworfen (keine Schreibrechte, Board gesperrt), fehlen die neuen Formen darin.
      const diff = await step2After(
        syncMessage((e) => {
          encoding.writeVarUint(e, syncProtocol.messageYjsSyncStep1);
          encoding.writeVarUint8Array(e, before);
        }),
      );
      const check = new Y.Doc();
      try {
        Y.applyUpdate(check, beforeState);
        Y.applyUpdate(check, diff);
        const shapes = check.getMap("shapes");
        if (!ids.every((id) => shapes.has(id))) throw new LiveBoardError("rejected");
      } finally {
        check.destroy();
      }
      return ids;
    },
    close,
  };
}
