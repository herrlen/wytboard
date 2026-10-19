import { describe, expect, it } from "vitest";
import { DEFAULT_TRUSTED_PROXIES, parseEnv, syncEnvSchema, webEnvSchema } from "./env.js";

describe("env", () => {
  it("setzt Standardwerte", () => {
    const env = parseEnv(syncEnvSchema, {
      DATABASE_URL: "postgres://u:p@localhost:5432/db",
      SYNC_SECRET: "s".repeat(32),
    });
    expect(env.PORT).toBe(3001);
  });

  it("nennt im Fehler nur den Schlüssel, nicht den Wert", () => {
    expect(() => parseEnv(syncEnvSchema, { DATABASE_URL: "geheim-kein-url" })).toThrow(
      /DATABASE_URL/,
    );
    expect(() => parseEnv(syncEnvSchema, { DATABASE_URL: "geheim-kein-url" })).not.toThrow(
      /geheim/,
    );
  });

  describe("SUPERADMIN_EMAILS", () => {
    const base = {
      DATABASE_URL: "postgres://u:p@localhost:5432/db",
      AUTH_SECRET: "a".repeat(32),
      SYNC_SECRET: "s".repeat(32),
    };

    it("ist ohne Wert leer", () => {
      expect(parseEnv(webEnvSchema, base).SUPERADMIN_EMAILS).toEqual([]);
      expect(parseEnv(webEnvSchema, { ...base, SUPERADMIN_EMAILS: "" }).SUPERADMIN_EMAILS).toEqual(
        [],
      );
    });

    it("trennt an Kommas, trimmt und schreibt klein", () => {
      const env = parseEnv(webEnvSchema, {
        ...base,
        SUPERADMIN_EMAILS: " Ops@Firma.de , ,b@x.test",
      });
      expect(env.SUPERADMIN_EMAILS).toEqual(["ops@firma.de", "b@x.test"]);
    });

    it("lehnt ungültige Adressen ab, ohne sie zu nennen", () => {
      const run = () => parseEnv(webEnvSchema, { ...base, SUPERADMIN_EMAILS: "kein-geheimnis" });
      expect(run).toThrow(/SUPERADMIN_EMAILS/);
      expect(run).not.toThrow(/kein-geheimnis/);
    });
  });

  it("TESTER_EMAILS: leer ohne Wert, sonst normalisierte Liste", () => {
    const base = {
      DATABASE_URL: "postgres://u:p@localhost:5432/db",
      AUTH_SECRET: "a".repeat(32),
      SYNC_SECRET: "s".repeat(32),
    };
    expect(parseEnv(webEnvSchema, base).TESTER_EMAILS).toEqual([]);
    expect(
      parseEnv(webEnvSchema, { ...base, TESTER_EMAILS: " Test@Gmail.com ,x@web.de" }).TESTER_EMAILS,
    ).toEqual(["test@gmail.com", "x@web.de"]);
    expect(() => parseEnv(webEnvSchema, { ...base, TESTER_EMAILS: "kaputt" })).toThrow(
      /TESTER_EMAILS/,
    );
  });

  describe("TRUSTED_PROXIES", () => {
    const base = {
      DATABASE_URL: "postgres://u:p@localhost:5432/db",
      AUTH_SECRET: "a".repeat(32),
      SYNC_SECRET: "s".repeat(32),
    };

    it("ohne Wert: private Netze", () => {
      expect(parseEnv(webEnvSchema, base).TRUSTED_PROXIES).toEqual([...DEFAULT_TRUSTED_PROXIES]);
      expect(parseEnv(webEnvSchema, { ...base, TRUSTED_PROXIES: " " }).TRUSTED_PROXIES).toEqual([
        ...DEFAULT_TRUSTED_PROXIES,
      ]);
    });

    it("eigene Liste, ungültige Einträge brechen den Start ab", () => {
      expect(
        parseEnv(webEnvSchema, { ...base, TRUSTED_PROXIES: "10.1.0.0/16, 203.0.113.7" })
          .TRUSTED_PROXIES,
      ).toEqual(["10.1.0.0/16", "203.0.113.7"]);
      expect(() => parseEnv(webEnvSchema, { ...base, TRUSTED_PROXIES: "proxy.local" })).toThrow(
        /TRUSTED_PROXIES/,
      );
    });
  });

  describe("MATOMO_*", () => {
    const base = {
      DATABASE_URL: "postgres://u:p@localhost:5432/db",
      AUTH_SECRET: "a".repeat(32),
      SYNC_SECRET: "s".repeat(32),
    };

    it("ohne Werte aus; ein Leerzeichen gilt als nicht gesetzt", () => {
      const env = parseEnv(webEnvSchema, { ...base, MATOMO_TOKEN: " ", MATOMO_SITE_ID: "" });
      expect(env.MATOMO_URL).toBeUndefined();
      expect(env.MATOMO_SITE_ID).toBeUndefined();
      expect(env.MATOMO_TOKEN).toBeUndefined();
    });

    it("liest Adresse, Site-ID und Token; ungültige Werte nennen nur den Schlüssel", () => {
      const env = parseEnv(webEnvSchema, {
        ...base,
        MATOMO_URL: "https://analytics.example.test",
        MATOMO_SITE_ID: "6",
        MATOMO_TOKEN: "t".repeat(32),
      });
      expect(env.MATOMO_SITE_ID).toBe("6");
      expect(() => parseEnv(webEnvSchema, { ...base, MATOMO_SITE_ID: "sechs" })).toThrow(
        /MATOMO_SITE_ID/,
      );
      expect(() => parseEnv(webEnvSchema, { ...base, MATOMO_URL: "kein-geheimnis" })).not.toThrow(
        /kein-geheimnis/,
      );
    });
  });
});
