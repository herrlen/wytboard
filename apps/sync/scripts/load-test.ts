/**
 * Lasttest Sprint 3: 25 Nutzer auf einem Board. Alle bewegen ihren Cursor mit 20 Hz, fünf ändern
 * laufend Formen. Gemessen: Latenz von Änderungen bis zu allen anderen Clients, Speicher.
 * Aufruf: pnpm --filter @wytboard/sync load-test
 */
import type { AddressInfo } from "node:net";
import { signTicket } from "@wytboard/shared/ticket";
import * as Y from "yjs";
import { SyncClient } from "../src/client.js";
import { createSyncServer, type SyncStore } from "../src/server.js";

const USERS = Number(process.env.USERS ?? 25);
const EDITORS = 5;
const SECONDS = Number(process.env.SECONDS ?? 15);
const secret = "l".repeat(32);
const workspaceId = "6f1c7d4e-3b9a-4f5e-8c1d-2a3b4c5d6e7f";
const boardId = "0b6a5b4c-1d2e-4f3a-9b8c-7d6e5f4a3b2c";

const memory = new Map<string, Uint8Array>();
const store: SyncStore = {
  load: async (_w, b) => memory.get(b) ?? null,
  save: async (_w, b, s) => void memory.set(b, s),
  hasAccess: async () => true,
};

const server = createSyncServer({ secret, store });
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = (server.address() as AddressInfo).port;

const clients = Array.from({ length: USERS }, (_, i) => {
  const t = signTicket(
    { boardId, workspaceId, role: "editor", sub: `u${i}`, name: `Nutzer ${i}` },
    secret,
  );
  return new SyncClient(`ws://127.0.0.1:${port}/boards/${boardId}?ticket=${t}`);
});
await Promise.all(clients.map((c) => c.synced$()));

const latencies: number[] = [];
const seen = new Map<string, number>();
for (const c of clients) {
  c.doc.getMap("shapes").observe((e) => {
    // Nur fremde Änderungen zählen – die eigene ist sofort lokal da
    if (e.transaction.local) return;
    for (const key of e.keysChanged) {
      const sentAt = Number(key.split(":")[1]);
      if (sentAt) latencies.push(Date.now() - sentAt);
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  });
}

const memBefore = process.memoryUsage().heapUsed;
const end = Date.now() + SECONDS * 1000;
let edits = 0;
const timers = clients.map((c) =>
  setInterval(() => {
    c.awareness.setLocalStateField("cursor", { x: Math.random() * 2000, y: Math.random() * 1000 });
  }, 50),
);
const editTimers = clients.slice(0, EDITORS).map((c, i) =>
  setInterval(() => {
    const shape = new Y.Map<unknown>();
    shape.set("x", Math.random() * 1000);
    shape.set("y", Math.random() * 1000);
    c.doc.getMap("shapes").set(`${i}-${edits++}:${Date.now()}`, shape);
  }, 200),
);
while (Date.now() < end) await new Promise((r) => setTimeout(r, 250));
for (const t of [...timers, ...editTimers]) clearInterval(t);
await new Promise((r) => setTimeout(r, 1000));

const sorted = latencies.sort((a, b) => a - b);
const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;
const complete = [...seen.values()].filter((n) => n === USERS - 1).length;
console.log(
  JSON.stringify(
    {
      users: USERS,
      seconds: SECONDS,
      edits,
      deliveredToAll: `${complete}/${edits}`,
      latencyMs: { median: q(0.5), p95: q(0.95), max: sorted.at(-1) ?? 0 },
      cursorUpdatesPerSecond: USERS * 20,
      heapMbDelta:
        Math.round(((process.memoryUsage().heapUsed - memBefore) / 1024 / 1024) * 10) / 10,
    },
    null,
    2,
  ),
);
for (const c of clients) c.close();
await server.flush();
server.close();
process.exit(0);
