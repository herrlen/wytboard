import { createServer, type Server } from "node:http";
import { WebSocketServer } from "ws";

/** Pings halten Verbindungen hinter Proxys offen, die Leerlauf trennen (Spike Sprint 0). */
const HEARTBEAT_MS = 25_000;

export function createSyncServer(): Server {
  const server = createServer((req, res) => {
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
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
  });

  // Nur für den Hosting-Spike: /echo sendet jede Nachricht zurück. Ab Sprint 3 ersetzt durch /boards/:id.
  const echo = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  echo.on("connection", (socket) => {
    let alive = true;
    socket.on("pong", () => (alive = true));
    const heartbeat = setInterval(() => {
      if (!alive) return socket.terminate();
      alive = false;
      socket.ping();
    }, HEARTBEAT_MS);
    socket.on("message", (data, isBinary) => socket.send(data, { binary: isBinary }));
    socket.on("close", () => clearInterval(heartbeat));
  });

  server.on("upgrade", (req, socket, head) => {
    if (req.url !== "/echo") {
      socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    echo.handleUpgrade(req, socket, head, (ws) => echo.emit("connection", ws, req));
  });

  server.on("close", () => echo.close());
  return server;
}
