import { createServer, type IncomingMessage, type Server } from "node:http";
import { TECH_LIMITS, canEditBoard } from "@wytboard/shared";
import { verifyTicket, type TicketPayload } from "@wytboard/shared/ticket";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as awarenessProtocol from "y-protocols/awareness";
import * as syncProtocol from "y-protocols/sync";
import WebSocket, { WebSocketServer } from "ws";
import * as Y from "yjs";

/** Pings halten Verbindungen hinter Proxys offen, die Leerlauf trennen (Spike Sprint 0). */
const HEARTBEAT_MS = 25_000;

/** Nachrichtentypen wie bei y-websocket */
export const MESSAGE_SYNC = 0;
export const MESSAGE_AWARENESS = 1;

/** Schließcodes für den Client: 4401 = Ticket ungültig, 4403 = kein Zugang (mehr), 4429 = Board voll */
export const CLOSE_UNAUTHORIZED = 4401;
export const CLOSE_FORBIDDEN = 4403;
export const CLOSE_FULL = 4429;

/** Ablage der Board-Stände und Rechteprüfung – in Produktion Postgres, in Tests im Speicher. */
export interface SyncStore {
  load(workspaceId: string, boardId: string): Promise<Uint8Array | null>;
  save(workspaceId: string, boardId: string, state: Uint8Array): Promise<void>;
  /** Gilt der Zugang aus dem Ticket noch? (Mitgliedschaft, Share-Link, Board nicht gelöscht) */
  hasAccess(ticket: TicketPayload): Promise<boolean>;
}

export interface SyncServerOptions {
  secret: string;
  store: SyncStore;
  saveIntervalMs?: number;
  recheckIntervalMs?: number;
  /** Protokoll ohne personenbezogene Daten (Regel 5) */
  log?: (message: string) => void;
}

interface Connection {
  ticket: TicketPayload;
  canEdit: boolean;
  /** Awareness-IDs, die diese Verbindung gesetzt hat – beim Trennen entfernen */
  clients: Set<number>;
}

class Room {
  readonly doc = new Y.Doc();
  readonly awareness = new awarenessProtocol.Awareness(this.doc);
  readonly conns = new Map<WebSocket, Connection>();
  readonly ready: Promise<void>;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;

  constructor(
    readonly boardId: string,
    readonly workspaceId: string,
    private readonly store: SyncStore,
    private readonly saveIntervalMs: number,
    private readonly log: (message: string) => void,
  ) {
    // Der Server selbst hat keinen Cursor
    this.awareness.setLocalState(null);
    this.ready = store.load(workspaceId, boardId).then((state) => {
      if (state && state.byteLength > 0) Y.applyUpdate(this.doc, state, "load");
    });
    this.doc.on("update", (update: Uint8Array, origin: unknown) => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      this.broadcast(encoding.toUint8Array(encoder), origin instanceof WebSocket ? origin : null);
      if (origin !== "load") this.markDirty();
    });
    this.awareness.on(
      "update",
      (
        { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
        origin: unknown,
      ) => {
        if (origin instanceof WebSocket) {
          const conn = this.conns.get(origin);
          if (conn) {
            for (const id of added) conn.clients.add(id);
            for (const id of removed) conn.clients.delete(id);
          }
        }
        const changed = [...added, ...updated, ...removed];
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(
          encoder,
          awarenessProtocol.encodeAwarenessUpdate(this.awareness, changed),
        );
        this.broadcast(encoding.toUint8Array(encoder), null);
      },
    );
  }

  private broadcast(message: Uint8Array, except: WebSocket | null): void {
    for (const socket of this.conns.keys()) {
      if (socket !== except && socket.readyState === WebSocket.OPEN) socket.send(message);
    }
  }

  private markDirty(): void {
    this.dirty = true;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => void this.save(), this.saveIntervalMs);
  }

  async save(): Promise<void> {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (!this.dirty) return;
    this.dirty = false;
    try {
      await this.store.save(this.workspaceId, this.boardId, Y.encodeStateAsUpdate(this.doc));
    } catch {
      this.dirty = true;
      this.log(`board=${this.boardId} speichern fehlgeschlagen, neuer Versuch`);
      this.saveTimer = setTimeout(() => void this.save(), this.saveIntervalMs);
    }
  }

  destroy(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.awareness.destroy();
    this.doc.destroy();
  }
}

function send(socket: WebSocket, message: Uint8Array): void {
  if (socket.readyState === WebSocket.OPEN) socket.send(message);
}

/** /boards/<uuid>?ticket=… → Board-ID und Ticket */
export function parseBoardUrl(url: string | undefined): { boardId: string; ticket: string } | null {
  if (!url) return null;
  const parsed = new URL(url, "http://sync.local");
  const match = /^\/boards\/([0-9a-f-]{36})$/.exec(parsed.pathname);
  const ticket = parsed.searchParams.get("ticket");
  if (!match?.[1] || !ticket) return null;
  return { boardId: match[1], ticket };
}

/**
 * Sync-Server: ein Yjs-Raum pro Board (KONZEPT §4.5). Das Ticket wird beim Connect geprüft
 * (Regel 1); Viewer und Commenter dürfen nur lesen – ihre Updates werden verworfen. Gespeichert
 * wird gedrosselt und beim Schließen des Raums.
 */
export function createSyncServer(options: SyncServerOptions): Server & { flush(): Promise<void> } {
  const saveIntervalMs = options.saveIntervalMs ?? TECH_LIMITS.syncSaveIntervalMs;
  const recheckIntervalMs = options.recheckIntervalMs ?? TECH_LIMITS.syncRecheckIntervalMs;
  const log = options.log ?? (() => {});
  const rooms = new Map<string, Room>();

  const server = createServer((req, res) => {
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          status: "ok",
          service: "sync",
          version: process.env.GIT_SHA?.slice(0, 7) ?? "dev",
          rooms: rooms.size,
        }),
      );
      return;
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "not_found" }));
  }) as Server & { flush(): Promise<void> };

  const wss = new WebSocketServer({ noServer: true, maxPayload: TECH_LIMITS.boardUpdateMaxBytes });

  function roomFor(ticket: TicketPayload): Room {
    let room = rooms.get(ticket.boardId);
    if (!room) {
      room = new Room(ticket.boardId, ticket.workspaceId, options.store, saveIntervalMs, log);
      rooms.set(ticket.boardId, room);
      log(`board=${ticket.boardId} Raum geöffnet (Räume: ${rooms.size})`);
    }
    return room;
  }

  async function closeRoomIfEmpty(room: Room): Promise<void> {
    if (room.conns.size > 0) return;
    await room.save();
    // Während des Speicherns kann jemand neu verbunden haben
    if (room.conns.size > 0 || rooms.get(room.boardId) !== room) return;
    rooms.delete(room.boardId);
    room.destroy();
    log(`board=${room.boardId} Raum geschlossen (Räume: ${rooms.size})`);
  }

  async function onConnection(socket: WebSocket, req: IncomingMessage): Promise<void> {
    // Sofort mitschreiben: Der Client sendet direkt nach dem Öffnen, während wir noch prüfen
    // und laden – ohne Puffer gingen diese Nachrichten verloren.
    const pending: Buffer[] = [];
    let handler: ((data: Buffer) => void) | null = null;
    socket.on("message", (data: Buffer, isBinary: boolean) => {
      if (!isBinary) return;
      if (handler) handler(data);
      else pending.push(data);
    });

    const target = parseBoardUrl(req.url);
    const ticket = target ? verifyTicket(target.ticket, options.secret) : null;
    if (!target || !ticket || ticket.boardId !== target.boardId) {
      socket.close(CLOSE_UNAUTHORIZED, "unauthorized");
      return;
    }
    if (!(await options.store.hasAccess(ticket).catch(() => false))) {
      socket.close(CLOSE_FORBIDDEN, "forbidden");
      return;
    }
    if (socket.readyState !== WebSocket.OPEN) return;
    const room = roomFor(ticket);
    if (room.workspaceId !== ticket.workspaceId) {
      socket.close(CLOSE_FORBIDDEN, "forbidden");
      return;
    }
    if (room.conns.size >= TECH_LIMITS.syncMaxConnectionsPerBoard) {
      socket.close(CLOSE_FULL, "full");
      return;
    }
    const conn: Connection = { ticket, canEdit: canEditBoard(ticket.role), clients: new Set() };
    room.conns.set(socket, conn);

    let alive = true;
    socket.on("pong", () => (alive = true));
    const heartbeat = setInterval(() => {
      if (!alive) return socket.terminate();
      alive = false;
      socket.ping();
    }, HEARTBEAT_MS);
    const recheck = setInterval(() => {
      void options.store
        .hasAccess(ticket)
        .catch(() => true)
        .then((ok) => {
          if (!ok) socket.close(CLOSE_FORBIDDEN, "forbidden");
        });
    }, recheckIntervalMs);

    socket.on("close", () => {
      clearInterval(heartbeat);
      clearInterval(recheck);
      room.conns.delete(socket);
      awarenessProtocol.removeAwarenessStates(room.awareness, [...conn.clients], null);
      void closeRoomIfEmpty(room);
    });

    function handle(data: Buffer): void {
      try {
        const decoder = decoding.createDecoder(new Uint8Array(data));
        const type = decoding.readVarUint(decoder);
        if (type === MESSAGE_SYNC) {
          const syncType = decoding.readVarUint(decoder);
          if (syncType === syncProtocol.messageYjsSyncStep1) {
            const encoder = encoding.createEncoder();
            encoding.writeVarUint(encoder, MESSAGE_SYNC);
            syncProtocol.readSyncStep1(decoder, encoder, room.doc);
            send(socket, encoding.toUint8Array(encoder));
          } else if (
            syncType === syncProtocol.messageYjsSyncStep2 ||
            syncType === syncProtocol.messageYjsUpdate
          ) {
            const update = decoding.readVarUint8Array(decoder);
            // Lesemodus serverseitig erzwingen: Updates von Viewern/Commentern verwerfen
            if (conn.canEdit) Y.applyUpdate(room.doc, update, socket);
          }
        } else if (type === MESSAGE_AWARENESS) {
          awarenessProtocol.applyAwarenessUpdate(
            room.awareness,
            decoding.readVarUint8Array(decoder),
            socket,
          );
        }
      } catch {
        // Kaputte Nachricht: Verbindung schließen, Raum bleibt unberührt
        socket.close(1003, "invalid message");
      }
    }

    await room.ready.catch(() => {
      socket.close(1011, "load failed");
    });
    if (socket.readyState !== WebSocket.OPEN) return;

    // Begrüßung: eigener Zustandsvektor (step 1) und alle bekannten Cursor
    const step1 = encoding.createEncoder();
    encoding.writeVarUint(step1, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(step1, room.doc);
    send(socket, encoding.toUint8Array(step1));
    const states = [...room.awareness.getStates().keys()];
    if (states.length > 0) {
      const aw = encoding.createEncoder();
      encoding.writeVarUint(aw, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(
        aw,
        awarenessProtocol.encodeAwarenessUpdate(room.awareness, states),
      );
      send(socket, encoding.toUint8Array(aw));
    }
    for (const data of pending.splice(0)) handle(data);
    handler = handle;
  }

  wss.on("connection", (socket: WebSocket, req: IncomingMessage) => void onConnection(socket, req));

  server.on("upgrade", (req, socket, head) => {
    if (!parseBoardUrl(req.url)) {
      socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  });

  /** Alle offenen Räume sofort speichern (Herunterfahren). */
  server.flush = async () => {
    await Promise.all([...rooms.values()].map((room) => room.save()));
  };

  server.on("close", () => {
    for (const socket of wss.clients) socket.terminate();
    wss.close();
    for (const room of rooms.values()) room.destroy();
    rooms.clear();
  });
  return server;
}
