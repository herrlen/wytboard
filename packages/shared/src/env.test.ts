import { describe, expect, it } from "vitest";
import { parseEnv, syncEnvSchema } from "./env.js";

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
});
