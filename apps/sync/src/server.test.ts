import type { AddressInfo } from "node:net";
import { signTicket, type TicketPayload } from "@wytboard/shared/ticket";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import * as Y from "yjs";
import { SyncClient } from "./client.js";
import { CLOSE_FORBIDDEN, CLOSE_UNAUTHORIZED, createSyncServer, type SyncStore } from "./server.js";

const secret = "t".repeat(32);
const workspaceId = "6f1c7d4e-3b9a-4f5e-8c1d-2a3b4c5d6e7f";
const boardId = "0b6a5b4c-1d2e-4f3a-9b8c-7d6e5f4a3b2c";
const saved = new Map<string, Uint8Array>();
const denied = new Set<string>();
const lockedBoards = new Set<string>();

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Langsame Prüfung und langsames Laden wie bei einer echten Datenbank
const store: SyncStore = {
  load: async (_w, b) => (await delay(30), saved.get(b) ?? null),
  save: async (_w, b, state) => void saved.set(b, state),
  hasAccess: async (t) => (await delay(30), !denied.has(t.sub)),
  isLocked: async (_w, b) => lockedBoards.has(b),
  setLocked: async (_w, b, locked) => void (locked ? lockedBoards.add(b) : lockedBoards.delete(b)),
};

const server = createSyncServer({ secret, store, saveIntervalMs: 20, recheckIntervalMs: 50 });
let base = "";

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

function ticket(p: Partial<Omit<TicketPayload, "exp">> = {}): string {
  return signTicket(
    { boardId, workspaceId, role: "editor", sub: "u1", name: "Test", ...p },
    secret,
  );
}

const url = (t: string, board = boardId) =>
  `ws://${base}/boards/${board}?ticket=${encodeURIComponent(t)}`;
const until = async (check: () => boolean, ms = 2000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 10));
  }
};

describe("Sync-Server", () => {
  it("antwortet auf /health", async () => {
    const response = await fetch(`http://${base}/health`);
    expect(await response.json()).toMatchObject({ status: "ok", service: "sync" });
  });

  it("lehnt unbekannte Pfade ab", async () => {
    const ws = new WebSocket(`ws://${base}/echo`);
    await expect(new Promise((_, reject) => ws.on("error", reject))).rejects.toThrow(/404/);
  });

  it("weist ungültige, fremde und abgelaufene Tickets ab", async () => {
    const bad = new SyncClient(url("kaputt"));
    expect(await bad.closed()).toBe(CLOSE_UNAUTHORIZED);
    const otherBoard = new SyncClient(
      url(ticket({ boardId: "11111111-2222-4333-8444-555555555555" })),
    );
    expect(await otherBoard.closed()).toBe(CLOSE_UNAUTHORIZED);
    const forged = new SyncClient(
      url(signTicket({ boardId, workspaceId, role: "owner", sub: "x", name: "x" }, "f".repeat(32))),
    );
    expect(await forged.closed()).toBe(CLOSE_UNAUTHORIZED);
  });

  it("synchronisiert zwei Clients in beide Richtungen und speichert", async () => {
    const a = new SyncClient(url(ticket({ sub: "a" })));
    const b = new SyncClient(url(ticket({ sub: "b" })));
    await Promise.all([a.synced$(), b.synced$()]);
    a.doc.getMap("shapes").set("s1", new Y.Map());
    await until(() => b.doc.getMap("shapes").has("s1"));
    b.doc.getMap("shapes").set("s2", new Y.Map());
    await until(() => a.doc.getMap("shapes").has("s2"));
    await until(() => saved.has(boardId));
    const stored = new Y.Doc();
    Y.applyUpdate(stored, saved.get(boardId)!);
    await until(() => {
      Y.applyUpdate(stored, saved.get(boardId)!);
      return stored.getMap("shapes").has("s2");
    });
    a.close();
    b.close();
  });

  it("neue Clients bekommen den gespeicherten Stand", async () => {
    const c = new SyncClient(url(ticket({ sub: "c" })));
    await c.synced$();
    await until(() => c.doc.getMap("shapes").has("s1"));
    c.close();
  });

  it("verwirft Änderungen von Viewern, verteilt aber ihren Cursor", async () => {
    const editor = new SyncClient(url(ticket({ sub: "e" })));
    const viewer = new SyncClient(url(ticket({ sub: "v", role: "viewer" })));
    await Promise.all([editor.synced$(), viewer.synced$()]);
    viewer.doc.getMap("shapes").set("hack", new Y.Map());
    viewer.awareness.setLocalStateField("cursor", { x: 1, y: 2 });
    await until(() => [...editor.awareness.getStates().values()].some((s) => s.cursor?.x === 1));
    await new Promise((r) => setTimeout(r, 100));
    expect(editor.doc.getMap("shapes").has("hack")).toBe(false);
    editor.close();
    viewer.close();
  });

  it("entfernt Cursor beim Trennen", async () => {
    const a = new SyncClient(url(ticket({ sub: "a2" })));
    const b = new SyncClient(url(ticket({ sub: "b2" })));
    await Promise.all([a.synced$(), b.synced$()]);
    b.awareness.setLocalStateField("cursor", { x: 5, y: 5 });
    await until(() => a.awareness.getStates().has(b.doc.clientID));
    b.close();
    await until(() => !a.awareness.getStates().has(b.doc.clientID));
    a.close();
  });

  it("trennt Verbindungen, deren Zugang entzogen wurde", async () => {
    const g = new SyncClient(url(ticket({ sub: "guest:abc12345", role: "editor" })));
    await g.synced$();
    denied.add("guest:abc12345");
    expect(await g.closed()).toBe(CLOSE_FORBIDDEN);
    const again = new SyncClient(url(ticket({ sub: "guest:abc12345" })));
    expect(await again.closed()).toBe(CLOSE_FORBIDDEN);
  });
});

describe("Sitzungskanal", () => {
  const board2 = "2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f";
  const open = async (p: Partial<Omit<TicketPayload, "exp">>) => {
    const client = new SyncClient(url(ticket({ boardId: board2, ...p }), board2));
    await client.synced$();
    await until(() => client.state !== undefined);
    return client;
  };
  const sticky = (client: SyncClient, id: string, type = "sticky") => {
    const shape = new Y.Map();
    shape.set("type", type);
    client.doc.getMap("shapes").set(id, shape);
  };

  it("schickt beim Verbinden den Zustand", async () => {
    const a = await open({ sub: "s-a" });
    expect(a.state?.state).toEqual({ locked: false, timer: null, voting: null, presenter: null });
    a.close();
  });

  it("Timer: nur ab Editor, für alle sichtbar", async () => {
    const editor = await open({ sub: "t-e", name: "Eva" });
    const viewer = await open({ sub: "t-v", role: "viewer" });
    viewer.command({ t: "timer.start", durationMs: 60_000 });
    await delay(80);
    expect(editor.state?.state.timer).toBeNull();
    editor.command({ t: "timer.start", durationMs: 60_000 });
    await until(() => viewer.state?.state.timer?.by === "Eva");
    editor.command({ t: "timer.pause" });
    await until(() => viewer.state?.state.timer?.endsAt === null);
    expect(viewer.state?.state.timer?.pausedRemainingMs).toBeGreaterThan(59_000);
    editor.command({ t: "timer.add", ms: 60_000 });
    await until(() => (viewer.state?.state.timer?.pausedRemainingMs ?? 0) > 110_000);
    editor.command({ t: "timer.stop" });
    await until(() => viewer.state?.state.timer === null);
    editor.close();
    viewer.close();
  });

  it("Voting: Viewer stimmt ab, Limit und Anonymität bis zum Ende", async () => {
    const editor = await open({ sub: "v-e" });
    const viewer = await open({ sub: "v-v", role: "viewer" });
    sticky(editor, "n1");
    sticky(editor, "n2");
    sticky(editor, "c1", "connector");
    await delay(50);
    viewer.command({ t: "vote.start", votesPerPerson: 2 });
    await delay(50);
    expect(editor.state?.state.voting).toBeNull();
    editor.command({ t: "vote.start", votesPerPerson: 2 });
    await until(() => viewer.state?.state.voting?.status === "open");
    viewer.command({ t: "vote.cast", shapeId: "n1", delta: 1 });
    viewer.command({ t: "vote.cast", shapeId: "n1", delta: 1 });
    viewer.command({ t: "vote.cast", shapeId: "n2", delta: 1 }); // über dem Limit
    viewer.command({ t: "vote.cast", shapeId: "c1", delta: 1 }); // nicht abstimmbar
    viewer.command({ t: "vote.cast", shapeId: "fehlt", delta: 1 });
    editor.command({ t: "vote.cast", shapeId: "n2", delta: 1 });
    await until(() => viewer.state?.state.voting?.voters === 2);
    expect(viewer.state?.myVotes).toEqual({ n1: 2 });
    expect(editor.state?.myVotes).toEqual({ n2: 1 });
    expect(editor.state?.state.voting?.totals).toBeNull();
    viewer.command({ t: "vote.cast", shapeId: "n1", delta: -1 });
    await until(() => viewer.state?.myVotes.n1 === 1);
    editor.command({ t: "vote.end" });
    await until(() => viewer.state?.state.voting?.status === "closed");
    expect(viewer.state?.state.voting?.totals).toEqual({ n1: 1, n2: 1 });
    viewer.command({ t: "vote.cast", shapeId: "n2", delta: 1 }); // nach dem Ende
    editor.command({ t: "vote.clear" });
    await until(() => viewer.state?.state.voting === null);
    editor.close();
    viewer.close();
  });

  it("Voting auf die Auswahl beschränkt und mit Laufzeit", async () => {
    const editor = await open({ sub: "w-e" });
    sticky(editor, "m1");
    sticky(editor, "m2");
    await delay(50);
    editor.command({ t: "vote.start", votesPerPerson: 3, scope: ["m1"], durationMs: 1000 });
    await until(() => editor.state?.state.voting?.status === "open");
    editor.command({ t: "vote.cast", shapeId: "m2", delta: 1 });
    editor.command({ t: "vote.cast", shapeId: "m1", delta: 1 });
    await until(() => editor.state?.myVotes.m1 === 1);
    expect(editor.state?.myVotes.m2).toBeUndefined();
    await until(() => editor.state?.state.voting?.status === "closed", 3000);
    expect(editor.state?.state.voting?.totals).toEqual({ m1: 1 });
    editor.command({ t: "vote.clear" });
    editor.close();
  });

  it("Reaktionen gehen an alle, mit Rate-Limit und fester Auswahl", async () => {
    const a = await open({ sub: "r-a", role: "viewer", name: "Gast" });
    const b = await open({ sub: "r-b" });
    for (let i = 0; i < 10; i++) a.command({ t: "reaction", emoji: "🎉", at: { x: 1, y: 2 } });
    a.command({ t: "reaction", emoji: "💩", at: { x: 1, y: 2 } });
    await delay(150);
    const got = b.session.filter((m) => m.t === "event");
    expect(got).toHaveLength(5);
    expect(got[0]).toEqual({
      t: "event",
      event: { t: "reaction", emoji: "🎉", at: { x: 1, y: 2 }, by: "Gast" },
    });
    a.close();
    b.close();
  });

  it("Alle zu mir holen: nur ab Editor, an alle anderen", async () => {
    const editor = await open({ sub: "h-e", name: "Mo" });
    const viewer = await open({ sub: "h-v", role: "viewer" });
    viewer.command({ t: "summon", view: { x: 0, y: 0, z: 1 } });
    editor.command({ t: "summon", view: { x: 10, y: 20, z: 2 } });
    await until(() => viewer.session.some((m) => m.t === "event"));
    await delay(50);
    expect(viewer.session.filter((m) => m.t === "event")).toEqual([
      { t: "event", event: { t: "summon", view: { x: 10, y: 20, z: 2 }, by: "Mo" } },
    ]);
    expect(editor.session.some((m) => m.t === "event")).toBe(false);
    editor.close();
    viewer.close();
  });

  it("Sperre: nur der Owner, blockiert Editoren, bleibt gespeichert", async () => {
    const owner = await open({ sub: "l-o", role: "owner" });
    const editor = await open({ sub: "l-e" });
    editor.command({ t: "lock", locked: true });
    await delay(80);
    expect(owner.state?.state.locked).toBe(false);
    owner.command({ t: "lock", locked: true });
    await until(() => editor.state?.state.locked === true);
    expect(lockedBoards.has(board2)).toBe(true);
    sticky(editor, "gesperrt");
    sticky(owner, "owner-darf");
    await until(() => editor.doc.getMap("shapes").has("owner-darf"));
    await delay(80);
    expect(owner.doc.getMap("shapes").has("gesperrt")).toBe(false);
    owner.close();
    editor.close();
    // Raum schließt, beim nächsten Öffnen kommt die Sperre aus dem Store
    await delay(100);
    const again = await open({ sub: "l-e2" });
    expect(again.state?.state.locked).toBe(true);
    const owner2 = await open({ sub: "l-o", role: "owner" });
    owner2.command({ t: "lock", locked: false });
    await until(() => again.state?.state.locked === false);
    again.close();
    owner2.close();
  });

  it("Kommentar-Hinweis ab Kommentieren, Wiederherstellen ab Bearbeiten", async () => {
    const commenter = await open({ sub: "c-c", role: "commenter" });
    const viewer = await open({ sub: "c-v", role: "viewer" });
    const editor = await open({ sub: "c-e", name: "Eda" });
    viewer.command({ t: "comments.changed" });
    commenter.command({ t: "restored", at: "x" });
    commenter.command({ t: "comments.changed" });
    editor.command({ t: "restored", at: "2026-10-13T10:00:00Z" });
    await until(() => viewer.session.filter((m) => m.t === "event").length === 2);
    await delay(50);
    // Reihenfolge zwischen zwei Absendern ist nicht festgelegt
    const events = viewer.session.filter((m) => m.t === "event");
    expect(events).toHaveLength(2);
    expect(events).toContainEqual({ t: "event", event: { t: "comments.changed" } });
    expect(events).toContainEqual({
      t: "event",
      event: { t: "restored", at: "2026-10-13T10:00:00Z", by: "Eda" },
    });
    // Absender bekommt den eigenen Hinweis nicht zurück
    expect(commenter.session.some((m) => m.t === "event" && m.event.t === "comments.changed")).toBe(
      false,
    );
    commenter.close();
    viewer.close();
    editor.close();
  });

  it("Präsentation endet, wenn die Verbindung trennt", async () => {
    const presenter = await open({ sub: "p-e", name: "Pia" });
    const viewer = await open({ sub: "p-v", role: "viewer" });
    viewer.command({ t: "present", frameId: "f1", clientId: 1 });
    await delay(50);
    expect(viewer.state?.state.presenter).toBeNull();
    presenter.command({ t: "present", frameId: "f1", clientId: 7 });
    await until(() => viewer.state?.state.presenter?.frameId === "f1");
    expect(viewer.state?.state.presenter).toEqual({ name: "Pia", clientId: 7, frameId: "f1" });
    presenter.close();
    await until(() => viewer.state?.state.presenter === null);
    viewer.close();
  });
});
