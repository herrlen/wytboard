import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as awarenessProtocol from "y-protocols/awareness";
import * as syncProtocol from "y-protocols/sync";
import {
  sessionCommandSchema,
  sessionServerMessageSchema,
  type SessionCommand,
  type SessionServerMessage,
} from "@wytboard/shared";
import type * as Y from "yjs";

/** Nachrichtentypen wie im Sync-Server (apps/sync/src/server.ts) */
const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;
const MESSAGE_SESSION = 2;
const CLOSE_UNAUTHORIZED = 4401;
const CLOSE_FORBIDDEN = 4403;
/** Rolle geändert: Seite neu laden, damit Oberfläche und Rechte wieder passen */
const CLOSE_ROLE_CHANGED = 4409;
/** Board hat die Größengrenze erreicht – weitere Änderungen nimmt der Server nicht an */
const CLOSE_TOO_LARGE = 4413;
/** Wartezeiten vor dem nächsten Verbindungsversuch */
const BACKOFF_MS = [500, 1000, 2000, 5000, 10_000, 15_000];

export type ConnectionStatus = "connecting" | "connected" | "offline" | "forbidden" | "tooLarge";

export interface SyncProviderOptions {
  doc: Y.Doc;
  boardId: string;
  /** Basis-URL des Sync-Servers, z. B. wss://sync.wytboard.com */
  url: string;
  /** Holt ein frisches Ticket (vor jedem Verbindungsversuch) */
  ticket: () => Promise<string>;
  onStatus: (status: ConnectionStatus) => void;
  /** Sitzungskanal: Zustand und Ereignisse vom Server (geprüft) */
  onSession?: (message: SessionServerMessage) => void;
  /** Rolle wurde geändert (Vorgabe: Seite neu laden) */
  onRoleChanged?: () => void;
}

/**
 * Verbindung eines Boards zum Sync-Server (Yjs-Sync- und Awareness-Protokoll). Eigene schlanke
 * Umsetzung statt y-websocket, damit vor jedem Neuverbinden ein frisches Ticket geholt wird –
 * der mittwald-Ingress trennt gelegentlich (DEPLOYMENT §5). Offline gemachte Änderungen bleiben
 * im Y.Doc und gehen beim Wiederverbinden über den Zustandsabgleich mit.
 */
export class SyncProvider {
  readonly awareness: awarenessProtocol.Awareness;
  private socket: WebSocket | null = null;
  private status: ConnectionStatus = "offline";
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;

  constructor(private readonly options: SyncProviderOptions) {
    this.awareness = new awarenessProtocol.Awareness(options.doc);
    options.doc.on("update", this.onDocUpdate);
    this.awareness.on("update", this.onAwarenessUpdate);
    window.addEventListener("online", this.reconnectNow);
    void this.connect();
  }

  get connected(): boolean {
    return this.status === "connected";
  }

  private setStatus(status: ConnectionStatus): void {
    if (status === this.status) return;
    this.status = status;
    this.options.onStatus(status);
  }

  private async connect(): Promise<void> {
    if (this.destroyed) return;
    this.setStatus("connecting");
    let ticket: string;
    try {
      ticket = await this.options.ticket();
    } catch (error) {
      if (error instanceof TicketDenied) return this.setStatus("forbidden");
      return this.scheduleRetry();
    }
    if (this.destroyed) return;
    const socket = new WebSocket(
      `${this.options.url}/boards/${this.options.boardId}?ticket=${encodeURIComponent(ticket)}`,
    );
    socket.binaryType = "arraybuffer";
    this.socket = socket;

    socket.onopen = () => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeSyncStep1(encoder, this.options.doc);
      sendOn(socket, encoding.toUint8Array(encoder));
      if (this.awareness.getLocalState() !== null) {
        this.sendAwareness([this.options.doc.clientID]);
      }
    };
    socket.onmessage = (event: MessageEvent<ArrayBuffer>) => this.onMessage(socket, event.data);
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      this.socket = null;
      // Cursor der anderen ausblenden, solange keine Verbindung besteht
      const others = [...this.awareness.getStates().keys()].filter(
        (id) => id !== this.options.doc.clientID,
      );
      awarenessProtocol.removeAwarenessStates(this.awareness, others, this);
      if (this.destroyed) return;
      if (event.code === CLOSE_FORBIDDEN) return this.setStatus("forbidden");
      if (event.code === CLOSE_TOO_LARGE) return this.setStatus("tooLarge");
      if (event.code === CLOSE_ROLE_CHANGED) {
        this.setStatus("connecting");
        return (this.options.onRoleChanged ?? (() => window.location.reload()))();
      }
      // 4401: Ticket abgelaufen o. ä. → sofort mit frischem Ticket neu verbinden
      if (event.code === CLOSE_UNAUTHORIZED && this.attempt === 0) {
        this.attempt++;
        return void this.connect();
      }
      this.scheduleRetry();
    };
  }

  private onMessage(socket: WebSocket, data: ArrayBuffer): void {
    const decoder = decoding.createDecoder(new Uint8Array(data));
    const type = decoding.readVarUint(decoder);
    if (type === MESSAGE_SYNC) {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      const syncType = syncProtocol.readSyncMessage(decoder, encoder, this.options.doc, this);
      if (encoding.length(encoder) > 1) sendOn(socket, encoding.toUint8Array(encoder));
      if (syncType === syncProtocol.messageYjsSyncStep2) {
        this.attempt = 0;
        this.setStatus("connected");
      }
    } else if (type === MESSAGE_AWARENESS) {
      awarenessProtocol.applyAwarenessUpdate(
        this.awareness,
        decoding.readVarUint8Array(decoder),
        this,
      );
    } else if (type === MESSAGE_SESSION) {
      let raw: unknown;
      try {
        raw = JSON.parse(decoding.readVarString(decoder));
      } catch {
        return;
      }
      const parsed = sessionServerMessageSchema.safeParse(raw);
      if (parsed.success) this.options.onSession?.(parsed.data);
    }
  }

  /** Sitzungsbefehl senden (Timer, Voting …). Ohne Verbindung: false – nichts wird gepuffert. */
  sendSession(command: SessionCommand): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    if (!sessionCommandSchema.safeParse(command).success) return false;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SESSION);
    encoding.writeVarString(encoder, JSON.stringify(command));
    this.send(encoding.toUint8Array(encoder));
    return true;
  }

  private scheduleRetry(): void {
    if (this.destroyed) return;
    this.setStatus("offline");
    const delay = BACKOFF_MS[Math.min(this.attempt++, BACKOFF_MS.length - 1)];
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => void this.connect(), delay);
  }

  private readonly reconnectNow = () => {
    if (this.socket || this.destroyed) return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.attempt = 0;
    void this.connect();
  };

  private send(message: Uint8Array): void {
    if (this.socket?.readyState === WebSocket.OPEN) sendOn(this.socket, message);
  }

  private sendAwareness(ids: number[]): void {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
    encoding.writeVarUint8Array(
      encoder,
      awarenessProtocol.encodeAwarenessUpdate(this.awareness, ids),
    );
    this.send(encoding.toUint8Array(encoder));
  }

  private readonly onDocUpdate = (update: Uint8Array, origin: unknown) => {
    // Vom Server empfangene oder geladene Stände nicht zurückschicken
    if (origin === this || origin === "load") return;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeUpdate(encoder, update);
    this.send(encoding.toUint8Array(encoder));
  };

  private readonly onAwarenessUpdate = (
    { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ) => {
    if (origin === this) return;
    this.sendAwareness([...added, ...updated, ...removed]);
  };

  /** Für Tests: Verbindung hart trennen (der Provider verbindet danach selbst neu). */
  dropConnection(): void {
    this.socket?.close();
  }

  destroy(): void {
    this.destroyed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    window.removeEventListener("online", this.reconnectNow);
    this.options.doc.off("update", this.onDocUpdate);
    this.awareness.off("update", this.onAwarenessUpdate);
    awarenessProtocol.removeAwarenessStates(this.awareness, [this.options.doc.clientID], "local");
    this.socket?.close();
    this.socket = null;
    this.awareness.destroy();
  }
}

/** lib0 liefert Uint8Array<ArrayBufferLike>; WebSocket.send erwartet einen ArrayBuffer-View. */
function sendOn(socket: WebSocket, message: Uint8Array): void {
  socket.send(message as Uint8Array<ArrayBuffer>);
}

/** Ticket wurde verweigert (kein Zugang) – nicht weiter versuchen. */
export class TicketDenied extends Error {}
