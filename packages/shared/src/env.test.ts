import { describe, expect, it } from "vitest";
import { parseEnv, syncEnvSchema, webEnvSchema } from "./env.js";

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
});
