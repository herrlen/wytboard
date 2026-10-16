import { describe, expect, it } from "vitest";
import { TECH_LIMITS } from "./limits.js";
import {
  changePasswordSchema,
  passwordLoginSchema,
  passwordSchema,
  setPasswordSchema,
} from "./schemas.js";

const firstError = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

describe("Passwort-Limits", () => {
  it("liegen bei 10 bis 128 Zeichen", () => {
    expect(TECH_LIMITS.passwordMinLength).toBe(10);
    expect(TECH_LIMITS.passwordMaxLength).toBe(128);
  });

  it("Reset-Links laufen nach höchstens einer Stunde ab", () => {
    expect(TECH_LIMITS.passwordResetTtlMinutes).toBeGreaterThan(0);
    expect(TECH_LIMITS.passwordResetTtlMinutes).toBeLessThanOrEqual(60);
  });
});

describe("passwordSchema", () => {
  it("nimmt genau die Grenzen an", () => {
    expect(passwordSchema.safeParse("a".repeat(10)).success).toBe(true);
    expect(passwordSchema.safeParse("a".repeat(128)).success).toBe(true);
  });

  it("lehnt zu kurz und zu lang mit Schlüssel ab", () => {
    expect(firstError(passwordSchema.safeParse("a".repeat(9)))).toBe("tooShort");
    expect(firstError(passwordSchema.safeParse("a".repeat(129)))).toBe("tooLong");
  });

  it("trimmt nicht – Leerzeichen gehören zum Passwort", () => {
    expect(passwordSchema.parse("  zehn Zeichen ")).toBe("  zehn Zeichen ");
  });
});

describe("setPasswordSchema", () => {
  it("verlangt zweimal dasselbe", () => {
    expect(
      setPasswordSchema.safeParse({ password: "korrekt-pferd", confirm: "korrekt-pferd" }).success,
    ).toBe(true);
    const mismatch = setPasswordSchema.safeParse({
      password: "korrekt-pferd",
      confirm: "anders-pferd",
    });
    expect(firstError(mismatch)).toBe("mismatch");
    expect(mismatch.error?.issues[0]?.path).toEqual(["confirm"]);
  });
});

describe("changePasswordSchema", () => {
  const base = {
    currentPassword: "altes-passwort",
    password: "neues-passwort",
    confirm: "neues-passwort",
  };

  it("nimmt einen gültigen Wechsel an", () => {
    expect(changePasswordSchema.safeParse(base).success).toBe(true);
  });

  it("verlangt das aktuelle Passwort", () => {
    expect(firstError(changePasswordSchema.safeParse({ ...base, currentPassword: "" }))).toBe(
      "required",
    );
  });

  it("lehnt ein unverändertes Passwort ab", () => {
    const same = {
      currentPassword: "gleich-bleibt",
      password: "gleich-bleibt",
      confirm: "gleich-bleibt",
    };
    expect(firstError(changePasswordSchema.safeParse(same))).toBe("same");
  });
});

describe("passwordLoginSchema", () => {
  it("normalisiert die Adresse und begrenzt das Passwort", () => {
    expect(passwordLoginSchema.parse({ email: "Ada@Example.com", password: "x" }).email).toBe(
      "ada@example.com",
    );
    expect(
      passwordLoginSchema.safeParse({ email: "ada@example.com", password: "x".repeat(129) })
        .success,
    ).toBe(false);
  });
});
