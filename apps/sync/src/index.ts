import {
  createDb,
  findMembership,
  getBoard,
  getBoardDocument,
  isShareLinkActive,
  isWorkspaceLocked,
  saveBoardDocument,
  setBoardLocked,
} from "@wytboard/db";
import { parseEnv, syncEnvSchema } from "@wytboard/shared";
import * as Y from "yjs";
import { createSyncServer, type SyncStore } from "./server.js";

/** Formen in einem gespeicherten Stand (für die Versionsliste) */
function countShapes(state: Uint8Array): number {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, state);
  const n = doc.getMap("shapes").size;
  doc.destroy();
  return n;
}

const env = parseEnv(syncEnvSchema, process.env);
const db = createDb(env.DATABASE_URL, { max: 5 });

/** Postgres-Anbindung: gleiche Abfragen wie die Web-App, jede mit workspaceId (Regel 1). */
const store: SyncStore = {
  load: (workspaceId, boardId) => getBoardDocument(db, workspaceId, boardId),
  async save(workspaceId, boardId, state) {
    // Mit dem gespeicherten Stand zusammenführen – HTTP-Speichern (Rückfall) kann dazwischenliegen
    await saveBoardDocument(
      db,
      workspaceId,
      boardId,
      (current) => {
        const doc = new Y.Doc();
        if (current) Y.applyUpdate(doc, current);
        Y.applyUpdate(doc, state);
        const merged = Y.encodeStateAsUpdate(doc);
        doc.destroy();
        return merged;
      },
      // Stündliche Version (Sprint 5b)
      { snapshot: { countShapes } },
    );
  },
  async hasAccess(ticket) {
    // Vom Betreiber gesperrt (ADR-003): niemand verbindet sich, offene Verbindungen fliegen bei
    // der nächsten Prüfung (recheck) raus.
    if (await isWorkspaceLocked(db, ticket.workspaceId)) return false;
    const board = await getBoard(db, ticket.workspaceId, ticket.boardId);
    if (!board || board.deletedAt) return false;
    if (ticket.shareLinkId) return isShareLinkActive(db, ticket.workspaceId, ticket.shareLinkId);
    return (await findMembership(db, { workspaceId: ticket.workspaceId }, ticket.sub)) !== null;
  },
  async isLocked(workspaceId, boardId) {
    return (await getBoard(db, workspaceId, boardId))?.locked ?? false;
  },
  setLocked: (workspaceId, boardId, locked) => setBoardLocked(db, workspaceId, boardId, locked),
};

const server = createSyncServer({
  secret: env.SYNC_SECRET,
  store,
  log: (message) => console.log(message),
});

server.listen(env.PORT, () => {
  console.log(`sync läuft auf Port ${env.PORT}`);
});

async function shutdown() {
  setTimeout(() => process.exit(1), 10_000).unref();
  await server.flush().catch(() => {});
  server.close(() => process.exit(0));
}
process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
