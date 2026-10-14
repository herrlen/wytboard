// Nachgebautes Matomo für E2E (Sprint 7b): liefert ein Mini-matomo.js, zählt Aufrufe von
// matomo.php und zeigt sie unter /hits. Nie im Live-Betrieb.
import { createServer } from "node:http";

const port = Number(process.env.PORT ?? 3102);
let hits = [];

const SCRIPT = `(function () {
  var cfg = {};
  function send() {
    var p = new URLSearchParams({ idsite: cfg.site, rec: "1", url: cfg.url || location.href,
      action_name: cfg.title || document.title, cookie: cfg.noCookies ? "0" : "1" });
    fetch(cfg.tracker + "?" + p.toString(), { keepalive: true });
  }
  function run(c) {
    var n = c[0], a = c.slice(1);
    if (n === "setTrackerUrl") cfg.tracker = a[0];
    else if (n === "setSiteId") cfg.site = a[0];
    else if (n === "setCustomUrl") cfg.url = a[0];
    else if (n === "setDocumentTitle") cfg.title = a[0];
    else if (n === "disableCookies") cfg.noCookies = true;
    else if (n === "trackPageView") send();
  }
  (window._paq || []).forEach(run);
  window._paq = { push: run };
})();`;

createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${port}`);
  if (url.pathname === "/health") return res.end("ok");
  if (url.pathname === "/matomo.js") {
    res.setHeader("Content-Type", "application/javascript");
    return res.end(SCRIPT);
  }
  if (url.pathname === "/matomo.php") {
    hits.push({
      query: Object.fromEntries(url.searchParams),
      userAgent: req.headers["user-agent"] ?? null,
      forwardedFor: req.headers["x-forwarded-for"] ?? null,
      cookie: req.headers.cookie ?? null,
      referer: req.headers.referer ?? null,
    });
    res.statusCode = 204;
    return res.end();
  }
  if (url.pathname === "/hits") {
    if (req.method === "DELETE") hits = [];
    res.setHeader("Content-Type", "application/json");
    return res.end(JSON.stringify(hits));
  }
  res.statusCode = 404;
  res.end();
}).listen(port);
