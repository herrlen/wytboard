import { encodeChanges, stateVector, type Editor } from "@wytboard/canvas";
import type * as Y from "yjs";

export type SaveStatus = "saved" | "saving" | "error";

/** Wartezeit nach der letzten Änderung, bevor gespeichert wird */
const DEBOUNCE_MS = 1000;
const RETRY_MS = [2000, 5000, 10_000, 30_000];
/** Vorschaubild höchstens so oft während der Arbeit */
const THUMBNAIL_EVERY_MS = 30_000;
const THUMBNAIL = { width: 480, height: 300 };
/** Browser begrenzen keepalive-Anfragen auf 64 kB */
const KEEPALIVE_MAX = 60 * 1024;

/** Lädt den gespeicherten Stand (leer bei neuen Boards). */
export async function loadDocument(boardId: string): Promise<Uint8Array> {
  const res = await fetch(`/api/boards/${boardId}/document`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Laden fehlgeschlagen: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/**
 * Speichert ein Board: 1 s nach der letzten Änderung, beim Verlassen per keepalive. Es werden nur
 * die Änderungen seit dem letzten erfolgreichen Speichern geschickt; der Server führt sie zusammen.
 */
export class BoardPersistence {
  private savedVector: Uint8Array;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<void> | null = null;
  private dirty = false;
  private retries = 0;
  private lastThumbnail = 0;
  private thumbnailDirty = false;
  private status: SaveStatus = "saved";
  private editor: Editor | null = null;
  /** Live verbunden: der Sync-Server speichert, HTTP nur als Rückfall */
  private live = false;

  constructor(
    private readonly boardId: string,
    private readonly doc: Y.Doc,
    private readonly onStatus: (status: SaveStatus) => void,
  ) {
    this.savedVector = stateVector(doc);
    doc.on("update", this.onUpdate);
    window.addEventListener("pagehide", this.onHide);
    document.addEventListener("visibilitychange", this.onVisibility);
    window.addEventListener("beforeunload", this.onBeforeUnload);
  }

  /**
   * Live-Verbindung an/aus. Solange live, speichert der Sync-Server; die Basis fürs HTTP-Speichern
   * rückt mit, damit beim Rückfall nur die Änderungen ab dem Verbindungsabbruch geschickt werden.
   * (Was der Server noch nicht hatte, gleicht Yjs beim Wiederverbinden ohnehin ab.)
   */
  setLive(live: boolean): void {
    this.live = live;
    if (!live) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.savedVector = stateVector(this.doc);
    this.dirty = false;
    this.retries = 0;
    this.setStatus("saved");
  }

  /** Editor fürs Vorschaubild. */
  attach(editor: Editor): void {
    this.editor = editor;
  }

  /**
   * Beim Verlassen der Seite (React-Unmount): offene Änderungen und Vorschaubild sichern. Das
   * Vorschaubild wird sofort gezeichnet – danach wird der Editor abgebaut.
   */
  dispose(): void {
    this.doc.off("update", this.onUpdate);
    window.removeEventListener("pagehide", this.onHide);
    document.removeEventListener("visibilitychange", this.onVisibility);
    window.removeEventListener("beforeunload", this.onBeforeUnload);
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const thumbnail = this.renderThumbnail(true);
    this.editor = null;
    if (this.dirty) void this.save();
    if (thumbnail) void this.sendThumbnail(thumbnail);
  }

  get hasUnsavedChanges(): boolean {
    return this.dirty;
  }

  /** Sofort speichern (z. B. „Erneut versuchen“). */
  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    void this.save();
  }

  /**
   * Vollständigen Stand und Vorschaubild jetzt speichern und abwarten – auch im Live-Betrieb,
   * in dem sonst der Sync-Server (gedrosselt) speichert. Für „Als Vorlage speichern“.
   * Der Server führt den Stand mit dem gespeicherten zusammen; doppelte Inhalte sind unschädlich.
   */
  async saveSnapshot(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.inFlight) await this.inFlight;
    this.thumbnailDirty = true;
    const thumbnail = this.renderThumbnail(true);
    await Promise.all([
      fetch(`/api/boards/${this.boardId}/document`, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: encodeChanges(this.doc) as BodyInit,
      }).catch(() => {}),
      thumbnail ? this.sendThumbnail(thumbnail) : Promise.resolve(),
    ]);
  }

  private setStatus(status: SaveStatus): void {
    if (status === this.status) return;
    this.status = status;
    this.onStatus(status);
  }

  private readonly onUpdate = (_update: Uint8Array, origin: unknown) => {
    if (origin === "load") return;
    this.thumbnailDirty = true;
    if (this.live) {
      this.savedVector = stateVector(this.doc);
      void this.saveThumbnail(false);
      return;
    }
    this.dirty = true;
    this.setStatus("saving");
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.save(), DEBOUNCE_MS);
  };

  private async save(): Promise<void> {
    if (this.inFlight) {
      await this.inFlight;
      if (!this.dirty) return;
    }
    const vector = stateVector(this.doc);
    const update = encodeChanges(this.doc, this.savedVector);
    this.dirty = false;
    this.inFlight = (async () => {
      try {
        const res = await fetch(`/api/boards/${this.boardId}/document`, {
          method: "PUT",
          headers: { "Content-Type": "application/octet-stream" },
          body: update as BodyInit,
        });
        if (!res.ok) throw new Error(String(res.status));
        this.savedVector = vector;
        this.retries = 0;
        if (!this.dirty) this.setStatus("saved");
        void this.saveThumbnail(false);
      } catch {
        this.dirty = true;
        this.setStatus("error");
        const delay = RETRY_MS[Math.min(this.retries++, RETRY_MS.length - 1)];
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.save(), delay);
      } finally {
        this.inFlight = null;
      }
    })();
    await this.inFlight;
  }

  /** Vorschaubild fürs Dashboard: beim Verlassen immer, sonst höchstens alle 30 s. */
  private renderThumbnail(force: boolean): HTMLCanvasElement | null {
    const editor = this.editor;
    if (!editor || !this.thumbnailDirty || editor.getState().readonly) return null;
    if (!force && Date.now() - this.lastThumbnail < THUMBNAIL_EVERY_MS) return null;
    const canvas = editor.renderThumbnail(THUMBNAIL.width, THUMBNAIL.height);
    if (!canvas) return null;
    this.lastThumbnail = Date.now();
    this.thumbnailDirty = false;
    return canvas;
  }

  private async saveThumbnail(force: boolean): Promise<void> {
    const canvas = this.renderThumbnail(force);
    if (canvas) await this.sendThumbnail(canvas);
  }

  private async sendThumbnail(canvas: HTMLCanvasElement): Promise<void> {
    // WebP, wo der Browser es kann (Safari liefert dann PNG)
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.8),
    );
    if (!blob) return;
    await fetch(`/api/boards/${this.boardId}/thumbnail`, {
      method: "PUT",
      body: blob,
      keepalive: blob.size < KEEPALIVE_MAX,
    }).catch(() => {
      this.thumbnailDirty = true;
    });
  }

  /** Tab wird geschlossen oder verlassen: Änderungen per keepalive hinterherschicken. */
  private readonly onHide = () => {
    if (!this.dirty) return;
    const update = encodeChanges(this.doc, this.savedVector);
    if (update.byteLength > KEEPALIVE_MAX) return;
    void fetch(`/api/boards/${this.boardId}/document`, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: update as BodyInit,
      keepalive: true,
    });
  };

  private readonly onVisibility = () => {
    if (document.visibilityState !== "hidden") return;
    this.onHide();
    void this.saveThumbnail(true);
  };

  private readonly onBeforeUnload = (e: BeforeUnloadEvent) => {
    // Nur warnen, wenn Speichern gerade scheitert – sonst trägt keepalive die letzten Änderungen.
    if (this.status === "error") e.preventDefault();
  };
}
