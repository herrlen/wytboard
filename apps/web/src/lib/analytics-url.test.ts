import { describe, expect, it } from "vitest";
import {
  createdMarker,
  normalisePath,
  normaliseReferrer,
  normaliseUrl,
  pageTitle,
  parseCreatedMarker,
} from "./analytics-url";

const hosts = { appHost: "app.wytboard.com" };
const UUID = "3f2b8c1e-6a4d-4b7e-9c2a-1d5e8f7a6b3c";

describe("normaliseUrl – App-Domain", () => {
  it("ersetzt Board-, Share-, Workspace- und Einladungs-Kennungen durch :id", () => {
    const cases: [string, string][] = [
      [`https://app.wytboard.com/b/${UUID}`, "https://app.wytboard.com/b/:id"],
      ["https://app.wytboard.com/s/AbC_dEf-123xyz789", "https://app.wytboard.com/s/:id"],
      ["https://app.wytboard.com/s/kurz", "https://app.wytboard.com/s/:id"],
      ["https://app.wytboard.com/w/studio-luy", "https://app.wytboard.com/w/:id"],
      [
        "https://app.wytboard.com/w/studio-luy/mitglieder",
        "https://app.wytboard.com/w/:id/mitglieder",
      ],
      ["https://app.wytboard.com/invite/tok3nTok3nTok3n", "https://app.wytboard.com/invite/:id"],
      ["https://app.wytboard.com/gesperrt/firma", "https://app.wytboard.com/gesperrt/:id"],
      ["https://app.wytboard.com/", "https://app.wytboard.com/"],
      ["https://app.wytboard.com/login", "https://app.wytboard.com/login"],
    ];
    for (const [input, expected] of cases) expect(normaliseUrl(input, hosts), input).toBe(expected);
  });

  it("entfernt alle Query-Parameter und Fragmente (Tokens, E-Mails, Viewport, Objekte)", () => {
    const url = normaliseUrl(
      `https://app.wytboard.com/w/firma/mitglieder?eingeladen=a@firma.de,b@firma.de&utm_source=x#token=geheim`,
      hosts,
    );
    expect(url).toBe("https://app.wytboard.com/w/:id/mitglieder");
    expect(
      normaliseUrl(
        `https://app.wytboard.com/b/${UUID}?x=120&y=-40&zoom=1.5&shape=${UUID}#obj=${UUID}`,
        hosts,
      ),
    ).toBe("https://app.wytboard.com/b/:id");
    expect(
      normaliseUrl(
        "https://app.wytboard.com/registrieren/bestaetigen?next=%2Fb%2Fx#token=abc",
        hosts,
      ),
    ).toBe("https://app.wytboard.com/registrieren/bestaetigen");
    expect(normaliseUrl("https://app.wytboard.com/login?next=/w/firma&email=a@b.de", hosts)).toBe(
      "https://app.wytboard.com/login",
    );
  });

  it("entfernt den internen Präfix /app und behält den Port", () => {
    expect(
      normaliseUrl("http://app.localhost:3100/app/b/1", { appHost: "app.localhost:3100" }),
    ).toBe("http://app.localhost:3100/b/:id");
  });
});

describe("normaliseUrl – Marketing-Domain", () => {
  it("behält Pfade und Vorlagen-Slugs, nur utm_* als Parameter", () => {
    expect(normaliseUrl("https://wytboard.com/vorlagen/retro", hosts)).toBe(
      "https://wytboard.com/vorlagen/retro",
    );
    expect(
      normaliseUrl(
        "https://wytboard.com/?utm_source=linkedin&utm_campaign=launch&gclid=abc&email=a@b.de#faq",
        hosts,
      ),
    ).toBe("https://wytboard.com/?utm_source=linkedin&utm_campaign=launch");
    expect(normaliseUrl("https://wytboard.com/?utm_source=a@b.de", hosts)).toBe(
      "https://wytboard.com/",
    );
  });

  it("ersetzt auch dort Zahlen, UUIDs, Tokens und Adressen", () => {
    expect(normaliseUrl(`https://wytboard.com/x/${UUID}/12345/a%40b.de`, hosts)).toBe(
      "https://wytboard.com/x/:id/:id/:id",
    );
  });

  it("ungültige Adresse ergibt nichts", () => {
    expect(normaliseUrl("kein url", hosts)).toBe("");
  });
});

describe("normaliseReferrer", () => {
  it("eigene Seiten normalisiert, fremde nur mit Herkunft", () => {
    expect(normaliseReferrer("https://wytboard.com/vorlagen/retro?utm_source=x", hosts)).toBe(
      "https://wytboard.com/vorlagen/retro?utm_source=x",
    );
    expect(normaliseReferrer(`https://app.wytboard.com/b/${UUID}?a=1`, hosts)).toBe(
      "https://app.wytboard.com/b/:id",
    );
    expect(normaliseReferrer("https://www.google.com/search?q=whiteboard", hosts)).toBe(
      "https://www.google.com/",
    );
    expect(normaliseReferrer("", hosts)).toBe("");
    expect(normaliseReferrer("android-app://com.google", hosts)).toBe("");
  });
});

describe("normalisePath", () => {
  it("lässt normale Wörter stehen", () => {
    expect(normalisePath("/w/firma/einstellungen", true)).toBe("/w/:id/einstellungen");
    expect(normalisePath("/passwort-vergessen", true)).toBe("/passwort-vergessen");
    expect(normalisePath("/vorlagen/business-model-canvas", false)).toBe(
      "/vorlagen/business-model-canvas",
    );
  });
});

describe("pageTitle", () => {
  it("generische Titel ohne Board- oder Workspace-Namen", () => {
    expect(pageTitle("app.wytboard.com", "/b/:id", true)).toBe("app.wytboard.com/Board");
    expect(pageTitle("app.wytboard.com", "/s/:id", true)).toBe("app.wytboard.com/Geteiltes Board");
    expect(pageTitle("app.wytboard.com", "/w/:id", true)).toBe("app.wytboard.com/Workspace");
    expect(pageTitle("app.wytboard.com", "/w/:id/mitglieder", true)).toBe(
      "app.wytboard.com/Mitglieder",
    );
    expect(pageTitle("app.wytboard.com", "/unbekannt", true)).toBe("app.wytboard.com/App");
    expect(pageTitle("wytboard.com", "/vorlagen", false)).toBe("wytboard.com/Vorlagen");
    expect(pageTitle("wytboard.com", "/vorlagen/retro", false)).toBe("wytboard.com/Vorlage retro");
    expect(pageTitle("wytboard.com", "/", false)).toBe("wytboard.com/Startseite");
    expect(pageTitle("wytboard.com", "/x/:id", false)).toBe("wytboard.com/Seite");
  });
});

describe("createdMarker", () => {
  it("nur Vorlagen-Slugs, „eigene-vorlage“ oder „blank“ – nie freier Text", () => {
    expect(createdMarker("retro")).toBe("#neu=retro");
    expect(createdMarker("eigene-vorlage")).toBe("#neu=eigene-vorlage");
    expect(createdMarker("Mein Board")).toBe("");
    expect(parseCreatedMarker("#neu=blank")).toBe("blank");
    expect(parseCreatedMarker("#neu=a b")).toBeNull();
    expect(parseCreatedMarker("")).toBeNull();
  });
});
