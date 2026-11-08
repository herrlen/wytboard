import { describe, expect, it } from "vitest";
import {
  contentSecurityPolicy,
  createNonce,
  nonceFromCsp,
  STATIC_SECURITY_HEADERS,
} from "./security-headers";

const directive = (csp: string, name: string) =>
  csp
    .split("; ")
    .find((d) => d.startsWith(`${name} `))
    ?.slice(name.length + 1);

describe("nonceFromCsp", () => {
  it("liest die Nonce aus der CSP der Anfrage", () => {
    const csp = contentSecurityPolicy({ nonce: "abc+/=", dev: false });
    expect(nonceFromCsp(csp)).toBe("abc+/=");
    expect(nonceFromCsp(null)).toBeUndefined();
    expect(nonceFromCsp("default-src 'self'")).toBeUndefined();
  });
});

describe("Content-Security-Policy", () => {
  const live = contentSecurityPolicy({
    nonce: "abc123",
    dev: false,
    syncUrl: "wss://sync.wytboard.com",
    appUrl: "https://app.wytboard.com",
    marketingUrl: "https://wytboard.com",
  });

  it("Skripte nur mit Nonce, kein eval im Live-Betrieb", () => {
    expect(directive(live, "script-src")).toBe("'self' 'nonce-abc123' 'strict-dynamic'");
    expect(live).not.toContain("unsafe-eval");
  });

  it("erlaubt den Sync-Server, verbietet Einbetten und Plugins", () => {
    expect(directive(live, "connect-src")).toBe("'self' wss://sync.wytboard.com blob: data:");
    expect(directive(live, "frame-ancestors")).toBe("'none'");
    expect(directive(live, "object-src")).toBe("'none'");
    expect(directive(live, "form-action")).toBe(
      "'self' https://app.wytboard.com https://wytboard.com",
    );
    expect(live).toContain("upgrade-insecure-requests");
  });

  it("Entwicklung: eval und HMR-WebSocket, ohne https kein Upgrade", () => {
    const dev = contentSecurityPolicy({
      nonce: "n",
      dev: true,
      syncUrl: "ws://localhost:3001",
      appUrl: "http://app.localhost:3000",
    });
    expect(directive(dev, "script-src")).toContain("'unsafe-eval'");
    expect(directive(dev, "connect-src")).toBe("'self' ws://localhost:3001 blob: data: ws:");
    expect(dev).not.toContain("upgrade-insecure-requests");
  });

  it("ignoriert kaputte Adressen", () => {
    const csp = contentSecurityPolicy({ nonce: "n", dev: false, syncUrl: "kaputt" });
    expect(directive(csp, "connect-src")).toBe("'self' blob: data:");
  });

  it("neue Nonce je Aufruf", () => {
    expect(createNonce()).not.toBe(createNonce());
    expect(createNonce()).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });

  it("feste Header gegen Clickjacking, MIME-Sniffing und HTTP-Downgrade", () => {
    const keys = Object.fromEntries(STATIC_SECURITY_HEADERS.map((h) => [h.key, h.value]));
    expect(keys["Strict-Transport-Security"]).toBe("max-age=31536000; includeSubDomains");
    expect(keys["X-Frame-Options"]).toBe("DENY");
    expect(keys["X-Content-Type-Options"]).toBe("nosniff");
    expect(keys["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
  });
});
