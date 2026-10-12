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

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Langsame Prüfung und langsames Laden wie bei einer echten Datenbank
const store: SyncStore = {
  load: async (_w, b) => (await delay(30), saved.get(b) ?? null),
  save: async (_w, b, state) => void saved.set(b, state),
  hasAccess: async (t) => (await delay(30), !denied.has(t.sub)),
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
