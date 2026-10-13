import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as awarenessProtocol from "y-protocols/awareness";
import * as syncProtocol from "y-protocols/sync";
import WebSocket from "ws";
import * as Y from "yjs";
import type { SessionCommand, SessionServerMessage } from "@wytboard/shared";
import { MESSAGE_AWARENESS, MESSAGE_SESSION, MESSAGE_SYNC } from "./server.js";

/**
 * Minimaler Node-Client für Tests und den Lasttest – gleiches Protokoll wie der Browser-Client
 * (apps/web/src/canvas/sync-provider.ts).
 */
export class SyncClient {
  readonly doc = new Y.Doc();
  readonly awareness = new awarenessProtocol.Awareness(this.doc);
  readonly socket: WebSocket;
  synced = false;
  /** Empfangene Sitzungsnachrichten (Zustand und Ereignisse) */
  readonly session: SessionServerMessage[] = [];
  closeCode: number | null = null;
  private readonly onSynced: Promise<void>;

  constructor(url: string) {
    this.socket = new WebSocket(url);
    this.socket.binaryType = "nodebuffer";
    let resolveSynced: () => void = () => {};
    this.onSynced = new Promise((resolve) => (resolveSynced = resolve));
    this.socket.on("open", () => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeSyncStep1(encoder, this.doc);
      this.socket.send(encoding.toUint8Array(encoder));
    });
    this.socket.on("message", (data: Buffer) => {
      const decoder = decoding.createDecoder(new Uint8Array(data));
      const type = decoding.readVarUint(decoder);
      if (type === MESSAGE_SYNC) {
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_SYNC);
        const syncType = syncProtocol.readSyncMessage(decoder, encoder, this.doc, this);
        if (encoding.length(encoder) > 1) this.socket.send(encoding.toUint8Array(encoder));
        if (syncType === syncProtocol.messageYjsSyncStep2 && !this.synced) {
          this.synced = true;
          resolveSynced();
        }
      } else if (type === MESSAGE_AWARENESS) {
        awarenessProtocol.applyAwarenessUpdate(
          this.awareness,
          decoding.readVarUint8Array(decoder),
          this,
        );
      } else if (type === MESSAGE_SESSION) {
        this.session.push(JSON.parse(decoding.readVarString(decoder)) as SessionServerMessage);
      }
    });
    this.socket.on("close", (code) => (this.closeCode = code));
    this.doc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin === this || this.socket.readyState !== WebSocket.OPEN) return;
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      this.socket.send(encoding.toUint8Array(encoder));
    });
    this.awareness.on(
      "update",
      (
        { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
        origin: unknown,
      ) => {
        if (origin === this || this.socket.readyState !== WebSocket.OPEN) return;
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(
          encoder,
          awarenessProtocol.encodeAwarenessUpdate(this.awareness, [
            ...added,
            ...updated,
            ...removed,
          ]),
        );
        this.socket.send(encoding.toUint8Array(encoder));
      },
    );
  }

  /** Sitzungsbefehl senden (ohne Prüfung im Client – der Server prüft) */
  command(command: SessionCommand | Record<string, unknown>): void {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SESSION);
    encoding.writeVarString(encoder, JSON.stringify(command));
    this.socket.send(encoding.toUint8Array(encoder));
  }

  /** Letzter empfangener Sitzungszustand */
  get state(): Extract<SessionServerMessage, { t: "state" }> | undefined {
    return this.session.filter((m) => m.t === "state").at(-1) as
      Extract<SessionServerMessage, { t: "state" }> | undefined;
  }

  synced$(): Promise<void> {
    return this.onSynced;
  }

  closed(): Promise<number> {
    if (this.closeCode !== null) return Promise.resolve(this.closeCode);
    return new Promise((resolve) => this.socket.once("close", (code) => resolve(code)));
  }

  close(): void {
    this.awareness.destroy();
    this.socket.close();
  }
}
