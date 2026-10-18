import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Command = (string | number | boolean)[];

/** Minimaler Browser: Adresse, Referrer, Skript-Einfügen und Matomo-Warteschlange. */
function fakeBrowser(href: string, referrer = "") {
  const scripts: { src: string; nonce?: string }[] = [];
  const listeners: string[] = [];
  const win = {
    location: new URL(href),
    _paq: [] as Command[],
  };
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", {
    referrer,
    head: { appendChild: (s: { src: string }) => scripts.push(s) },
    createElement: () => ({}),
    addEventListener: (type: string) => listeners.push(type),
  });
  // Kein Browser-Speicher: jeder Zugriff würde hier auffallen
  const forbidden = () => {
    throw new Error("Browser-Speicher benutzt");
  };
  vi.stubGlobal("sessionStorage", { getItem: forbidden, setItem: forbidden });
  vi.stubGlobal("localStorage", { getItem: forbidden, setItem: forbidden });
  const go = (next: string) => {
    win.location = new URL(next);
  };
  return { win, scripts, listeners, go };
}

const load = async () => {
  vi.resetModules();
  return import("./analytics");
};

const sentUrls = (paq: Command[]) => paq.filter((c) => c[0] === "setCustomUrl").map((c) => c[1]);

describe("analytics", () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date("2026-10-18T12:00:00Z") }));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("ohne initMatomo passiert nichts", async () => {
    const b = fakeBrowser("https://app.wytboard.com/b/1");
    const a = await load();
    a.trackPage();
    a.trackEvent("Export", "png");
    expect(b.win._paq).toEqual([]);
  });

  it("Event vor dem Start des Trackers (Hydrierung) kommt nach dem ersten Seitenaufruf", async () => {
    const b = fakeBrowser("https://app.wytboard.com/w/firma/mitglieder?eingeladen=a@firma.de");
    const a = await load();
    a.trackEvent("Team", "Member invited", undefined, 1);
    a.initMatomo({ siteId: "6", appHost: "app.wytboard.com" });
    a.trackPage();
    expect(b.win._paq.slice(-2)).toEqual([
      ["trackPageView"],
      ["trackEvent", "Team", "Member invited", "", 1],
    ]);
  });

  it("erster Aufruf: cookielos, Do Not Track, eigener Tracker, normalisierte Adresse und Referrer", async () => {
    const b = fakeBrowser(
      "https://app.wytboard.com/registrieren/bestaetigen?next=%2F#token=geheim123456789",
      "https://wytboard.com/vorlagen/retro?utm_source=x",
    );
    const a = await load();
    a.initMatomo({ siteId: "6", appHost: "app.wytboard.com", nonce: "n0nce" });
    a.trackPage();
    expect(b.win._paq).toEqual([
      ["disableCookies"],
      ["setDoNotTrack", true],
      ["setTrackerUrl", "/stat"],
      ["setSiteId", "6"],
      ["setReferrerUrl", "https://wytboard.com/vorlagen/retro?utm_source=x"],
      ["setCustomUrl", "https://app.wytboard.com/registrieren/bestaetigen"],
      ["setDocumentTitle", "app.wytboard.com/Registrierung bestätigen"],
      ["trackPageView"],
    ]);
    expect(b.scripts).toEqual([{ async: true, src: "/stat.js", nonce: "n0nce" }]);
    // In der App kein Klick-Listener
    expect(b.listeners).toEqual([]);
    expect(JSON.stringify(b.win._paq)).not.toContain("geheim");
  });

  it("Routenwechsel: Referrer = vorige Seite, keine Doppelzählung derselben Adresse", async () => {
    const b = fakeBrowser("https://app.wytboard.com/w/firma");
    const a = await load();
    a.initMatomo({ siteId: "6", appHost: "app.wytboard.com" });
    a.trackPage();
    a.trackPage();
    b.go("https://app.wytboard.com/b/11111111-2222-4333-8444-555555555555");
    a.trackPage();
    // Anderes Board, gleiche normalisierte Adresse: trotzdem ein eigener Aufruf
    b.go("https://app.wytboard.com/b/66666666-2222-4333-8444-555555555555");
    a.trackPage();
    expect(sentUrls(b.win._paq)).toEqual([
      "https://app.wytboard.com/w/:id",
      "https://app.wytboard.com/b/:id",
      "https://app.wytboard.com/b/:id",
    ]);
    expect(b.win._paq.filter((c) => c[0] === "trackPageView")).toHaveLength(3);
    const referrers = b.win._paq.filter((c) => c[0] === "setReferrerUrl").map((c) => c[1]);
    // Erster Aufruf ohne Referrer: leer gesetzt, damit Matomo nicht document.referrer nimmt
    expect(referrers).toEqual([
      "",
      "https://app.wytboard.com/w/:id",
      "https://app.wytboard.com/b/:id",
    ]);
  });

  it("Website: Klick-Listener für CTAs", async () => {
    const b = fakeBrowser("https://wytboard.com/");
    const a = await load();
    a.initMatomo({ siteId: "6", appHost: "app.wytboard.com" });
    expect(b.listeners).toEqual(["click"]);
  });

  it("Event vor dem Seitenaufruf seiner Seite wartet auf diesen", async () => {
    const b = fakeBrowser("https://app.wytboard.com/w/firma/mitglieder");
    const a = await load();
    a.initMatomo({ siteId: "6", appHost: "app.wytboard.com" });
    a.trackPage();
    b.go("https://app.wytboard.com/w/firma/mitglieder?eingeladen=a@firma.de");
    a.trackEvent("Team", "Member invited", undefined, 2);
    expect(b.win._paq.filter((c) => c[0] === "trackEvent")).toHaveLength(0);
    a.trackPage();
    const tail = b.win._paq.slice(-2);
    expect(tail).toEqual([["trackPageView"], ["trackEvent", "Team", "Member invited", "", 2]]);
    expect(JSON.stringify(b.win._paq)).not.toContain("@");
  });

  it("Board angelegt: Anker #neu=<art> nach der Weiterleitung, danach aus der Adresszeile", async () => {
    const b = fakeBrowser(
      "https://app.wytboard.com/b/11111111-2222-4333-8444-555555555555#neu=retro",
    );
    const replaced: string[] = [];
    (b.win as unknown as { history: unknown }).history = {
      state: { next: 1 },
      replaceState: (_s: unknown, _t: string, url: string) => replaced.push(url),
    };
    const a = await load();
    a.initMatomo({ siteId: "6", appHost: "app.wytboard.com" });
    a.trackPage();
    expect(b.win._paq.slice(-2)).toEqual([
      ["trackPageView"],
      ["trackEvent", "Board", "Created", "retro"],
    ]);
    expect(replaced).toEqual(["/b/11111111-2222-4333-8444-555555555555"]);
    expect(sentUrls(b.win._paq)).toEqual(["https://app.wytboard.com/b/:id"]);
  });

  it("Anker zählt nur auf einer Board-Seite und nur mit gültiger Art", async () => {
    for (const href of [
      "https://app.wytboard.com/w/firma#neu=retro",
      "https://app.wytboard.com/b/1#neu=<script>",
      "https://wytboard.com/b/1#neu=retro",
    ]) {
      const b = fakeBrowser(href);
      const a = await load();
      a.initMatomo({ siteId: "6", appHost: "app.wytboard.com" });
      a.trackPage();
      expect(
        b.win._paq.some((c) => c[0] === "trackEvent"),
        href,
      ).toBe(false);
    }
  });
});
