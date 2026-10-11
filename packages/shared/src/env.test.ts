import { describe, expect, it } from "vitest";
import { parseEnv, syncEnvSchema } from "./env.js";

describe("env", () => {
  it("setzt Standardwerte", () => {
    expect(parseEnv(syncEnvSchema, {}).PORT).toBe(3001);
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
