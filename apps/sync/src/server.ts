import { createServer, type IncomingMessage, type Server } from "node:http";
import {
  TECH_LIMITS,
  VOTABLE_TYPES,
  canEditWhileLocked,
  canSendSessionCommand,
  sessionCommandSchema,
  type BoardRole,
  type SessionCommand,
  type SessionServerMessage,
  type SessionState,
  type TimerState,
} from "@wytboard/shared";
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
/** Sitzungskanal (Sprint 5a): JSON-Befehle bzw. Zustand/Ereignisse, siehe @wytboard/shared/session */
export const MESSAGE_SESSION = 2;

/**
 * Schließcodes für den Client: 4401 = Ticket ungültig oder schon benutzt, 4403 = kein Zugang
 * (mehr), 4409 = Rolle geändert (neu laden), 4413 = Board zu groß, 4420 = zu viele Nachrichten,
 * 4429 = Board voll, 1013 = Rechteprüfung gerade nicht möglich (später erneut versuchen).
 */
export const CLOSE_UNAUTHORIZED = 4401;
export const CLOSE_FORBIDDEN = 4403;
export const CLOSE_ROLE_CHANGED = 4409;
export const CLOSE_TOO_LARGE = 4413;
export const CLOSE_RATE_LIMITED = 4420;
export const CLOSE_FULL = 4429;
export const CLOSE_TRY_AGAIN = 1013;

/** Ablage der Board-Stände und Rechteprüfung – in Produktion Postgres, in Tests im Speicher. */
export interface SyncStore {
  load(workspaceId: string, boardId: string): Promise<Uint8Array | null>;
  save(workspaceId: string, boardId: string, state: Uint8Array): Promise<void>;
  /**
   * Aktuelle Board-Rolle zum Ticket oder null ohne Zugang (Mitgliedschaft bzw. Share-Link
   * widerrufen, Board gelöscht, Workspace gesperrt). Ein Fehler (DB weg) gilt nie als Zugang.
   */
  hasAccess(ticket: TicketPayload): Promise<BoardRole | null>;
  /** Board gesperrt? (nur der Owner darf dann noch ändern) */
  isLocked(workspaceId: string, boardId: string): Promise<boolean>;
  setLocked(workspaceId: string, boardId: string, locked: boolean): Promise<void>;
}

export interface SyncServerOptions {
  secret: string;
  store: SyncStore;
  saveIntervalMs?: number;
  recheckIntervalMs?: number;
  /** Protokoll ohne personenbezogene Daten (Regel 5) */
  log?: (message: string) => void;
  /** Größter Board-Stand in Bytes (Tests: kleiner) */
  maxDocumentBytes?: number;
  /** Nachrichten-Budget je Verbindung (Tests: kleiner) */
  rateLimit?: { windowMs: number; messages: number; bytes: number };
}

/** Nachrichten und Bytes einer Verbindung im laufenden Zeitfenster */
interface Budget {
  windowStart: number;
  messages: number;
  bytes: number;
}

interface Connection {
  ticket: TicketPayload;
  /** Aktuelle Rolle – beim Connect und bei jeder Prüfung aus der Datenbank, nicht aus dem Ticket */
  role: BoardRole;
  /** Awareness-IDs, die diese Verbindung gesetzt hat – beim Trennen entfernen */
  clients: Set<number>;
  /** Zeitpunkte der letzten Reaktionen (Rate-Limit) */
  reactions: number[];
}

interface Voting {
  id: number;
  status: "open" | "closed";
  votesPerPerson: number;
  scope: Set<string> | null;
  endsAt: number | null;
  by: string;
  /** Punkte je Person (ticket.sub) und Form */
  votes: Map<string, Map<string, number>>;
  timeout: ReturnType<typeof setTimeout> | null;
}

const VOTABLE = new Set<string>(VOTABLE_TYPES);

function encodeSession(message: SessionServerMessage): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, MESSAGE_SESSION);
  encoding.writeVarString(encoder, JSON.stringify(message));
  return encoding.toUint8Array(encoder);
}

class Room {
  readonly doc = new Y.Doc();
  readonly awareness = new awarenessProtocol.Awareness(this.doc);
  readonly conns = new Map<WebSocket, Connection>();
  readonly ready: Promise<void>;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;
  locked = false;
  private timer: TimerState | null = null;
  private voting: Voting | null = null;
  private votingSeq = 0;
  private presenter: { name: string; clientId: number; frameId: string; socket: WebSocket } | null =
    null;
  /**
   * Größe des Stands (Schätzung: zuletzt gemessen plus alle seither angenommenen Updates). Genau
   * gemessen wird erst nahe der Grenze und dann höchstens alle `remeasureBytes` – das Kodieren
   * eines großen Stands kostet Zeit.
   */
  private size = 0;
  private measured = 0;

  constructor(
    readonly boardId: string,
    readonly workspaceId: string,
    private readonly store: SyncStore,
    private readonly saveIntervalMs: number,
    private readonly log: (message: string) => void,
    private readonly maxBytes: number,
  ) {
    // Der Server selbst hat keinen Cursor
    this.awareness.setLocalState(null);
    this.ready = Promise.all([
      store.load(workspaceId, boardId),
      store.isLocked(workspaceId, boardId),
    ]).then(([state, locked]) => {
      if (state && state.byteLength > 0) Y.applyUpdate(this.doc, state, "load");
      this.size = this.measured = state?.byteLength ?? 0;
      this.locked = locked;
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

  canEdit(conn: Connection): boolean {
    return canEditWhileLocked(conn.role, this.locked);
  }

  /**
   * Update eines Clients übernehmen – false, wenn der Stand damit über `maxBytes` wüchse (dann
   * bleibt das Dokument unverändert).
   */
  applyClientUpdate(update: Uint8Array, socket: WebSocket): boolean {
    if (this.size + update.byteLength > this.maxBytes) {
      const remeasureBytes = Math.min(1024 * 1024, Math.ceil(this.maxBytes / 8));
      if (this.size - this.measured < remeasureBytes) return false;
      this.size = this.measured = Y.encodeStateAsUpdate(this.doc).byteLength;
      if (this.size + update.byteLength > this.maxBytes) return false;
    }
    Y.applyUpdate(this.doc, update, socket);
    this.size += update.byteLength;
    return true;
  }

  /**
   * Darf diese Verbindung die Awareness-ID setzen? Nur eigene IDs, höchstens
   * `syncAwarenessClientsPerConnection`; eine ID einer anderen Verbindung derselben Person (alter
   * Socket nach Netzwechsel) geht über, fremde nie.
   */
  claimClient(socket: WebSocket, conn: Connection, clientId: number): boolean {
    if (conn.clients.has(clientId)) return true;
    for (const [other, c] of this.conns) {
      if (other === socket || !c.clients.has(clientId)) continue;
      if (c.ticket.sub !== conn.ticket.sub) return false;
      c.clients.delete(clientId);
    }
    if (conn.clients.size >= TECH_LIMITS.syncAwarenessClientsPerConnection) return false;
    conn.clients.add(clientId);
    return true;
  }

  private sessionState(): SessionState {
    const voting = this.voting;
    return {
      locked: this.locked,
      timer: this.timer,
      voting: voting && {
        id: voting.id,
        status: voting.status,
        votesPerPerson: voting.votesPerPerson,
        scope: voting.scope && [...voting.scope],
        endsAt: voting.endsAt,
        by: voting.by,
        voters: [...voting.votes.values()].filter((v) => v.size > 0).length,
        totals: voting.status === "closed" ? this.voteTotals(voting) : null,
      },
      presenter: this.presenter && {
        name: this.presenter.name,
        clientId: this.presenter.clientId,
        frameId: this.presenter.frameId,
      },
    };
  }

  private voteTotals(voting: Voting): Record<string, number> {
    const totals: Record<string, number> = {};
    for (const mine of voting.votes.values()) {
      for (const [id, n] of mine) totals[id] = (totals[id] ?? 0) + n;
    }
    return totals;
  }

  /** Zustand an eine oder alle Verbindungen – je Verbindung mit den eigenen Punkten. */
  sendSession(only?: WebSocket): void {
    const state = this.sessionState();
    for (const [socket, conn] of this.conns) {
      if (only && socket !== only) continue;
      const mine = this.voting?.votes.get(conn.ticket.sub);
      send(
        socket,
        encodeSession({
          t: "state",
          serverNow: Date.now(),
          state,
          myVotes: mine ? Object.fromEntries(mine) : {},
        }),
      );
    }
  }

  /** Verbindung getrennt: eine laufende Präsentation endet. */
  dropConnection(socket: WebSocket): void {
    if (this.presenter?.socket === socket) {
      this.presenter = null;
      this.sendSession();
    }
  }

  /**
   * Sitzungsbefehl ausführen. Rolle und Schema sind geprüft; hier stehen die fachlichen Regeln.
   * Rückgabe true = Zustand hat sich geändert.
   */
  async command(socket: WebSocket, conn: Connection, cmd: SessionCommand): Promise<boolean> {
    const now = Date.now();
    const name = conn.ticket.name;
    switch (cmd.t) {
      case "lock": {
        if (cmd.locked === this.locked) return false;
        try {
          await this.store.setLocked(this.workspaceId, this.boardId, cmd.locked);
        } catch {
          this.log(`board=${this.boardId} Sperre speichern fehlgeschlagen`);
          return false;
        }
        this.locked = cmd.locked;
        return true;
      }
      case "summon":
        this.broadcast(
          encodeSession({ t: "event", event: { t: "summon", view: cmd.view, by: name } }),
          socket,
        );
        return false;
      case "reaction": {
        conn.reactions = conn.reactions.filter((at) => now - at < 1000);
        if (conn.reactions.length >= TECH_LIMITS.reactionsPerSecond) return false;
        conn.reactions.push(now);
        this.broadcast(
          encodeSession({
            t: "event",
            event: { t: "reaction", emoji: cmd.emoji, at: cmd.at, by: name },
          }),
          null,
        );
        return false;
      }
      case "comments.changed":
      case "restored": {
        // Nur ein Anstoß zum Neuladen bzw. ein Hinweis – gleiches Rate-Limit wie Reaktionen
        conn.reactions = conn.reactions.filter((at) => now - at < 1000);
        if (conn.reactions.length >= TECH_LIMITS.reactionsPerSecond) return false;
        conn.reactions.push(now);
        const event =
          cmd.t === "restored"
            ? { t: "restored" as const, at: cmd.at, by: name }
            : { t: "comments.changed" as const };
        this.broadcast(encodeSession({ t: "event", event }), socket);
        return false;
      }
      case "timer.start":
        this.timer = {
          durationMs: cmd.durationMs,
          endsAt: now + cmd.durationMs,
          pausedRemainingMs: null,
          by: name,
        };
        return true;
      case "timer.pause":
        if (!this.timer || this.timer.endsAt === null) return false;
        this.timer = {
          ...this.timer,
          endsAt: null,
          pausedRemainingMs: Math.max(0, this.timer.endsAt - now),
        };
        return true;
      case "timer.resume":
        if (!this.timer || this.timer.pausedRemainingMs === null) return false;
        this.timer = {
          ...this.timer,
          endsAt: now + this.timer.pausedRemainingMs,
          pausedRemainingMs: null,
        };
        return true;
      case "timer.stop":
        if (!this.timer) return false;
        this.timer = null;
        return true;
      case "timer.add": {
        const timer = this.timer;
        if (!timer) return false;
        const remaining =
          timer.endsAt !== null ? timer.endsAt - now : (timer.pausedRemainingMs ?? 0);
        const next = Math.min(TECH_LIMITS.timerMaxMs, Math.max(0, remaining + cmd.ms));
        this.timer = {
          ...timer,
          durationMs: Math.min(TECH_LIMITS.timerMaxMs, Math.max(timer.durationMs, next)),
          endsAt: timer.endsAt !== null ? now + next : null,
          pausedRemainingMs: timer.endsAt !== null ? null : next,
        };
        return true;
      }
      case "vote.start": {
        if (this.voting?.timeout) clearTimeout(this.voting.timeout);
        const voting: Voting = {
          id: ++this.votingSeq,
          status: "open",
          votesPerPerson: cmd.votesPerPerson,
          scope: cmd.scope ? new Set(cmd.scope) : null,
          endsAt: cmd.durationMs ? now + cmd.durationMs : null,
          by: name,
          votes: new Map(),
          timeout: null,
        };
        if (cmd.durationMs) {
          voting.timeout = setTimeout(() => {
            if (this.voting !== voting || voting.status !== "open") return;
            voting.status = "closed";
            voting.timeout = null;
            this.sendSession();
          }, cmd.durationMs);
        }
        this.voting = voting;
        return true;
      }
      case "vote.cast": {
        const voting = this.voting;
        if (!voting || voting.status !== "open") return false;
        if (voting.scope && !voting.scope.has(cmd.shapeId)) return false;
        const shape = this.doc.getMap("shapes").get(cmd.shapeId);
        if (!(shape instanceof Y.Map) || !VOTABLE.has(shape.get("type") as string)) return false;
        let mine = voting.votes.get(conn.ticket.sub);
        if (!mine) voting.votes.set(conn.ticket.sub, (mine = new Map()));
        const current = mine.get(cmd.shapeId) ?? 0;
        if (cmd.delta === 1) {
          const used = [...mine.values()].reduce((a, b) => a + b, 0);
          if (used >= voting.votesPerPerson) return false;
          mine.set(cmd.shapeId, current + 1);
        } else {
          if (current === 0) return false;
          if (current === 1) mine.delete(cmd.shapeId);
          else mine.set(cmd.shapeId, current - 1);
        }
        return true;
      }
      case "vote.end":
        if (!this.voting || this.voting.status !== "open") return false;
        if (this.voting.timeout) clearTimeout(this.voting.timeout);
        this.voting.timeout = null;
        this.voting.status = "closed";
        return true;
      case "vote.clear":
        if (!this.voting) return false;
        if (this.voting.timeout) clearTimeout(this.voting.timeout);
        this.voting = null;
        return true;
      case "present":
        if (cmd.frameId === null) {
          if (this.presenter?.socket !== socket) return false;
          this.presenter = null;
          return true;
        }
        this.presenter = { name, clientId: cmd.clientId, frameId: cmd.frameId, socket };
        return true;
    }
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
    if (this.voting?.timeout) clearTimeout(this.voting.timeout);
    this.awareness.destroy();
    this.doc.destroy();
  }
}

/**
 * Awareness-Update eines Clients prüfen und neu kodieren: nur eigene Client-IDs (claimClient),
 * Name und Kennung in `user` immer aus dem Ticket – niemand erscheint als jemand anderes.
 * null = nichts übrig.
 */
export function sanitizeAwareness(
  raw: Uint8Array,
  claim: (clientId: number) => boolean,
  ticket: Pick<TicketPayload, "sub" | "name">,
): Uint8Array | null {
  const decoder = decoding.createDecoder(raw);
  const count = decoding.readVarUint(decoder);
  const entries: { clientId: number; clock: number; state: string }[] = [];
  for (let i = 0; i < count; i++) {
    const clientId = decoding.readVarUint(decoder);
    const clock = decoding.readVarUint(decoder);
    const parsed: unknown = JSON.parse(decoding.readVarString(decoder));
    if (!claim(clientId)) continue;
    let state: unknown = null;
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      const user = record.user;
      state =
        user !== null && typeof user === "object" && !Array.isArray(user)
          ? { ...record, user: { ...user, id: ticket.sub, name: ticket.name } }
          : record;
    }
    entries.push({ clientId, clock, state: JSON.stringify(state) });
  }
  if (entries.length === 0) return null;
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, entries.length);
  for (const entry of entries) {
    encoding.writeVarUint(encoder, entry.clientId);
    encoding.writeVarUint(encoder, entry.clock);
    encoding.writeVarString(encoder, entry.state);
  }
  return encoding.toUint8Array(encoder);
}

/** Nachricht ins Budget der Verbindung zählen – false, wenn das Zeitfenster schon voll ist. */
export function spend(
  budget: Budget,
  bytes: number,
  limit: { windowMs: number; messages: number; bytes: number },
  now = Date.now(),
): boolean {
  if (now - budget.windowStart >= limit.windowMs) {
    budget.windowStart = now;
    budget.messages = 0;
    budget.bytes = 0;
  }
  budget.messages++;
  budget.bytes += bytes;
  return budget.messages <= limit.messages && budget.bytes <= limit.bytes;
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
  const maxDocumentBytes = options.maxDocumentBytes ?? TECH_LIMITS.boardDocumentMaxBytes;
  const rateLimit = options.rateLimit ?? {
    windowMs: TECH_LIMITS.syncRateWindowMs,
    messages: TECH_LIMITS.syncMessagesPerWindow,
    bytes: TECH_LIMITS.syncBytesPerWindow,
  };
  const rooms = new Map<string, Room>();
  /** Schon benutzte Tickets (jti → Ablauf in ms): jedes Ticket öffnet nur eine Verbindung */
  const usedTickets = new Map<string, number>();

  /** false, wenn das Ticket schon einmal benutzt wurde; merkt es sich bis zum Ablauf. */
  function useTicket(ticket: TicketPayload, now = Date.now()): boolean {
    for (const [jti, exp] of usedTickets) if (exp < now) usedTickets.delete(jti);
    if (!ticket.jti) return true;
    if (usedTickets.has(ticket.jti)) return false;
    usedTickets.set(ticket.jti, ticket.exp * 1000);
    return true;
  }

  /** Aktuelle Rolle; ein Fehler bei der Prüfung ergibt "error" – nie Zugang. */
  async function currentRole(ticket: TicketPayload): Promise<BoardRole | null | "error"> {
    try {
      return await options.store.hasAccess(ticket);
    } catch {
      return "error";
    }
  }

  const server = createServer((req, res) => {
    // sync.wytboard.com nie in Suchmaschinen (wie die App-Domain)
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        // Bewusst ohne Zahl offener Räume – die verrät nach außen, wie viel gerade los ist
        JSON.stringify({
          status: "ok",
          service: "sync",
          version: process.env.GIT_SHA?.slice(0, 7) ?? "dev",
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
      room = new Room(
        ticket.boardId,
        ticket.workspaceId,
        options.store,
        saveIntervalMs,
        log,
        maxDocumentBytes,
      );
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
    // Budget gilt ab der ersten Nachricht – auch für das, was vor der Prüfung gepuffert wird
    const budget: Budget = { windowStart: Date.now(), messages: 0, bytes: 0 };
    socket.on("message", (data: Buffer, isBinary: boolean) => {
      if (socket.readyState !== WebSocket.OPEN) return;
      if (!spend(budget, data.byteLength, rateLimit)) {
        log(`board=${target?.boardId ?? "?"} zu viele Nachrichten, Verbindung getrennt`);
        socket.close(CLOSE_RATE_LIMITED, "rate limited");
        return;
      }
      if (!isBinary) return;
      if (handler) handler(data);
      else pending.push(data);
    });

    const target = parseBoardUrl(req.url);
    const ticket = target ? verifyTicket(target.ticket, options.secret) : null;
    if (!target || !ticket || ticket.boardId !== target.boardId || !useTicket(ticket)) {
      socket.close(CLOSE_UNAUTHORIZED, "unauthorized");
      return;
    }
    const role = await currentRole(ticket);
    if (role === "error") {
      socket.close(CLOSE_TRY_AGAIN, "try again");
      return;
    }
    if (!role) {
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
    const conn: Connection = { ticket, role, clients: new Set(), reactions: [] };
    room.conns.set(socket, conn);

    let alive = true;
    socket.on("pong", () => (alive = true));
    const heartbeat = setInterval(() => {
      if (!alive) return socket.terminate();
      alive = false;
      socket.ping();
    }, HEARTBEAT_MS);
    // Entzogene Rechte und geänderte Rollen greifen spätestens nach recheckIntervalMs. Eine
    // geänderte Rolle gilt sofort serverseitig; der Client lädt neu (4409), damit die Oberfläche
    // passt. Ohne Antwort der Datenbank wird getrennt (der Client verbindet später neu).
    const recheck = setInterval(() => {
      void currentRole(ticket).then((now) => {
        if (socket.readyState !== WebSocket.OPEN) return;
        if (now === "error") return socket.close(CLOSE_TRY_AGAIN, "try again");
        if (!now) return socket.close(CLOSE_FORBIDDEN, "forbidden");
        if (now !== conn.role) {
          conn.role = now;
          socket.close(CLOSE_ROLE_CHANGED, "role changed");
        }
      });
    }, recheckIntervalMs);

    socket.on("close", () => {
      clearInterval(heartbeat);
      clearInterval(recheck);
      room.conns.delete(socket);
      room.dropConnection(socket);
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
            // Lesemodus serverseitig erzwingen: Updates von Viewern/Commentern und – bei
            // gesperrtem Board – von allen außer dem Owner verwerfen
            if (room.canEdit(conn) && !room.applyClientUpdate(update, socket)) {
              log(`board=${room.boardId} Stand zu groß, Update abgelehnt`);
              socket.close(CLOSE_TOO_LARGE, "document too large");
            }
          }
        } else if (type === MESSAGE_AWARENESS) {
          const update = sanitizeAwareness(
            decoding.readVarUint8Array(decoder),
            (clientId) => room.claimClient(socket, conn, clientId),
            conn.ticket,
          );
          if (update) awarenessProtocol.applyAwarenessUpdate(room.awareness, update, socket);
        } else if (type === MESSAGE_SESSION) {
          const raw = decoding.readVarString(decoder);
          if (raw.length > TECH_LIMITS.sessionCommandMaxBytes) return;
          const parsed = sessionCommandSchema.safeParse(JSON.parse(raw));
          // Ungültige oder unerlaubte Befehle still verwerfen (wie Updates von Viewern)
          if (!parsed.success || !canSendSessionCommand(conn.role, parsed.data.t)) return;
          void room.command(socket, conn, parsed.data).then((changed) => {
            if (changed) room.sendSession();
          });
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
    room.sendSession(socket);
    for (const data of pending.splice(0)) handle(data);
    handler = handle;
  }

  wss.on("connection", (socket: WebSocket, req: IncomingMessage) => void onConnection(socket, req));

  server.on("upgrade", (req, socket, head) => {
    if (!parseBoardUrl(req.url)) {
      socket.write(
        "HTTP/1.1 404 Not Found\r\nX-Robots-Tag: noindex, nofollow\r\nConnection: close\r\n\r\n",
      );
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
