import { describe, expect, it } from "vitest";
import { translator } from "../i18n";
import { asPasswordError, passwordErrorText } from "./password-errors";

describe("Passwort-Fehlertexte", () => {
  it("unbekannte Schlüssel werden zu „generic“", () => {
    expect(asPasswordError("tooShort")).toBe("tooShort");
    expect(asPasswordError("INVALID_PASSWORD")).toBe("generic");
    expect(asPasswordError(undefined)).toBe("generic");
  });

  it("setzt die Limits aus limits.ts ein – auf Deutsch und Englisch", () => {
    expect(passwordErrorText(translator("de"), "tooShort")).toContain("10");
    expect(passwordErrorText(translator("en"), "tooLong")).toContain("128");
  });
});
