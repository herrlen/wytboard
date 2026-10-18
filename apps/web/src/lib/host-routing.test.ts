import { describe, expect, it } from "vitest";
import { isAppHost, noindexHeader, resolveHost } from "./host-routing";

const APP_URL = "https://app.wytboard.com";

describe("resolveHost", () => {
  it("lässt die Marketing-Startseite durch", () => {
    expect(resolveHost("wytboard.com", "/", APP_URL)).toEqual({ type: "next" });
  });

  it("schreibt Anfragen an den App-Host auf /app um", () => {
    expect(resolveHost("app.wytboard.com", "/", APP_URL)).toEqual({
      type: "rewrite",
      pathname: "/app",
    });
    expect(resolveHost("app.wytboard.com", "/b/123", APP_URL)).toEqual({
      type: "rewrite",
      pathname: "/app/b/123",
    });
  });

  it("ignoriert den Port beim Host-Vergleich", () => {
    expect(resolveHost("app.localhost:3000", "/", "http://app.localhost:3000")).toEqual({
      type: "rewrite",
      pathname: "/app",
    });
  });

  it("leitet /app auf der Marketing-Domain zur App-Domain weiter", () => {
    expect(resolveHost("wytboard.com", "/app/b/1", APP_URL)).toEqual({
      type: "redirect",
      url: "https://app.wytboard.com/b/1",
    });
  });

  it("lässt /api auf dem App-Host unverändert (Better Auth)", () => {
    expect(resolveHost("app.wytboard.com", "/api/auth/get-session", APP_URL)).toEqual({
      type: "next",
    });
  });

  it("lässt /health auf allen Hosts unverändert", () => {
    expect(resolveHost("app.wytboard.com", "/health", APP_URL)).toEqual({ type: "next" });
    expect(resolveHost("wytboard.com", "/health", APP_URL)).toEqual({ type: "next" });
  });

  it("lässt den Matomo-Proxy /stat und /stat.js auf beiden Hosts unverändert", () => {
    for (const host of ["app.wytboard.com", "wytboard.com"]) {
      expect(resolveHost(host, "/stat", APP_URL)).toEqual({ type: "next" });
      expect(resolveHost(host, "/stat.js", APP_URL)).toEqual({ type: "next" });
    }
    // Nur genau diese Pfade, nicht alles, was mit /stat beginnt
    expect(resolveHost("app.wytboard.com", "/statistik", APP_URL)).toEqual({
      type: "rewrite",
      pathname: "/app/statistik",
    });
  });
});

describe("noindexHeader", () => {
  it("erkennt die App-Domain unabhängig von Port und Schreibweise", () => {
    expect(isAppHost("APP.wytboard.com:443", APP_URL)).toBe(true);
    expect(isAppHost("wytboard.com", APP_URL)).toBe(false);
    expect(isAppHost(null, APP_URL)).toBe(false);
  });

  it("App-Domain immer noindex – Seiten, Share-Links und API", () => {
    for (const path of ["/", "/login", "/s/abc", "/b/1", "/api/share/session", "/health"])
      expect(noindexHeader("app.wytboard.com", path, APP_URL), path).toBe(true);
  });

  it("Marketing-Domain: nur die API, nie die Seiten", () => {
    expect(noindexHeader("wytboard.com", "/api/auth/get-session", APP_URL)).toBe(true);
    for (const path of ["/", "/vorlagen", "/vorlagen/retro", "/datenschutz", "/apidoku"])
      expect(noindexHeader("wytboard.com", path, APP_URL), path).toBe(false);
  });
});
