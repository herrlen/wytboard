import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { createSyncServer } from "./server.js";

const server = createSyncServer();
let base = "";

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

describe("sync server", () => {
  it("antwortet auf /health", async () => {
    const response = await fetch(`http://${base}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "ok", service: "sync" });
  });

  it("liefert 404 für unbekannte Pfade", async () => {
    expect((await fetch(`http://${base}/nope`)).status).toBe(404);
  });

  it("sendet Nachrichten über /echo zurück", async () => {
    const ws = new WebSocket(`ws://${base}/echo`);
    const reply = await new Promise<string>((resolve, reject) => {
      ws.on("open", () => ws.send("hallo"));
      ws.on("message", (data) => resolve(data.toString()));
      ws.on("error", reject);
    });
    ws.close();
    expect(reply).toBe("hallo");
  });

  it("lehnt Upgrades auf anderen Pfaden ab", async () => {
    const ws = new WebSocket(`ws://${base}/boards/x`);
    await expect(new Promise((_, reject) => ws.on("error", reject))).rejects.toThrow(/404/);
  });
});
