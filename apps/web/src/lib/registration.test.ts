import { describe, expect, it, vi } from "vitest";
import { TECH_LIMITS } from "@wytboard/shared";
import {
  checkRegistrationConfirmation,
  confirmRegistrationUrl,
  handleRegistration,
  type ConfirmDeps,
  type RegistrationDeps,
} from "./registration";

const APP = "https://app.example.test";

function registrationDeps(overrides: Partial<RegistrationDeps> = {}) {
  return {
    accountExists: vi.fn(async () => false),
    hashPassword: vi.fn(async (pw: string) => `scrypt:${pw}`),
    newToken: vi.fn(() => "tok_1234567890abcdef"),
    hashToken: vi.fn((t: string) => `sha:${t}`),
    savePending: vi.fn(async () => {}),
    deleteExpired: vi.fn(async () => 0),
    allow: vi.fn(() => true),
    sendConfirmMail: vi.fn(async () => {}),
    sendExistingMail: vi.fn(async () => {}),
    ...overrides,
  } satisfies RegistrationDeps;
}

const input = {
  name: "  Ada  ",
  email: " Ada@Firma.example ",
  password: "lang-genug-123",
  next: "/",
};

describe("confirmRegistrationUrl", () => {
  it("Token im Fragment, Rücksprungziel geprüft in der Query", () => {
    expect(confirmRegistrationUrl(APP, "abc", "/")).toBe(
      `${APP}/registrieren/bestaetigen#token=abc`,
    );
    expect(confirmRegistrationUrl(APP, "abc", "/invite/xyz")).toBe(
      `${APP}/registrieren/bestaetigen?next=%2Finvite%2Fxyz#token=abc`,
    );
    // Fremdes Ziel fällt weg (offene Weiterleitung)
    expect(confirmRegistrationUrl(APP, "abc", "//evil.example")).toBe(
      `${APP}/registrieren/bestaetigen#token=abc`,
    );
  });
});

describe("handleRegistration", () => {
  it("neue Adresse: räumt auf, speichert Hash statt Passwort und Token-Hash, schickt den Link", async () => {
    const deps = registrationDeps();
    expect(await handleRegistration({ ...input, next: "/invite/abc" }, APP, deps)).toBe("pending");
    expect(deps.deleteExpired).toHaveBeenCalledOnce();
    expect(deps.savePending).toHaveBeenCalledWith({
      email: "ada@firma.example",
      name: "Ada",
      passwordHash: "scrypt:lang-genug-123",
      tokenHash: "sha:tok_1234567890abcdef",
    });
    expect(deps.sendConfirmMail).toHaveBeenCalledWith(
      "ada@firma.example",
      `${APP}/registrieren/bestaetigen?next=%2Finvite%2Fabc#token=tok_1234567890abcdef`,
    );
    expect(deps.sendExistingMail).not.toHaveBeenCalled();
  });

  it("vorhandenes Konto: keine Registrierung, stattdessen Mail „schon ein Konto“", async () => {
    const deps = registrationDeps({ accountExists: vi.fn(async () => true) });
    expect(await handleRegistration(input, APP, deps)).toBe("existing");
    expect(deps.sendExistingMail).toHaveBeenCalledWith("ada@firma.example");
    expect(deps.savePending).not.toHaveBeenCalled();
    expect(deps.sendConfirmMail).not.toHaveBeenCalled();
    expect(deps.allow).toHaveBeenCalledWith(
      expect.stringMatching(/^register-existing:/),
      TECH_LIMITS.registrationExistingMailsPerEmail,
      TECH_LIMITS.authAttemptWindowMs,
    );
  });

  it("vorhandenes Konto über dem Limit: keine Mail (kein Mail-Bombing)", async () => {
    const deps = registrationDeps({
      accountExists: vi.fn(async () => true),
      allow: vi.fn(() => false),
    });
    expect(await handleRegistration(input, APP, deps)).toBe("existingRateLimited");
    expect(deps.sendExistingMail).not.toHaveBeenCalled();
  });
});

function confirmDeps(overrides: Partial<ConfirmDeps> = {}) {
  return {
    findPending: vi.fn(async () => ({
      id: "r1",
      email: "ada@firma.example",
      name: "Ada",
      passwordHash: "scrypt:richtig-123",
    })),
    hashToken: vi.fn((t: string) => `sha:${t}`),
    hashPassword: vi.fn(async () => "x"),
    verifyPassword: vi.fn(async (hash: string, pw: string) => hash === `scrypt:${pw}`),
    recordFailure: vi.fn(async () => 1),
    consume: vi.fn(async () => true),
    accountExists: vi.fn(async () => false),
    ...overrides,
  } satisfies ConfirmDeps;
}

describe("checkRegistrationConfirmation", () => {
  it("richtiges Passwort: Zeile wird verbraucht", async () => {
    const deps = confirmDeps();
    const result = await checkRegistrationConfirmation("tok", "richtig-123", deps);
    expect(result).toEqual({
      ok: true,
      row: expect.objectContaining({ email: "ada@firma.example" }),
    });
    expect(deps.findPending).toHaveBeenCalledWith("sha:tok");
    expect(deps.consume).toHaveBeenCalledWith("r1");
    expect(deps.recordFailure).not.toHaveBeenCalled();
  });

  it("unbekanntes, abgelaufenes oder gesperrtes Token: ungültig, gleiche Hash-Arbeit", async () => {
    const deps = confirmDeps({ findPending: vi.fn(async () => null) });
    expect(await checkRegistrationConfirmation("tok", "egal-egal-1", deps)).toEqual({
      ok: false,
      error: "INVALID_LINK",
    });
    expect(deps.hashPassword).toHaveBeenCalledOnce();
    expect(deps.consume).not.toHaveBeenCalled();
  });

  it("falsches Passwort zählt; beim letzten erlaubten Versuch ist der Link gesperrt", async () => {
    const deps = confirmDeps();
    expect(await checkRegistrationConfirmation("tok", "falsch-falsch", deps)).toEqual({
      ok: false,
      error: "WRONG_PASSWORD",
    });
    expect(deps.recordFailure).toHaveBeenCalledWith("r1");
    expect(deps.consume).not.toHaveBeenCalled();

    vi.mocked(deps.recordFailure).mockResolvedValueOnce(TECH_LIMITS.registrationConfirmAttempts);
    expect(await checkRegistrationConfirmation("tok", "falsch-falsch", deps)).toEqual({
      ok: false,
      error: "INVALID_LINK",
    });
  });

  it("schon verbraucht (gleichzeitiger Versuch): ungültig", async () => {
    const deps = confirmDeps({ consume: vi.fn(async () => false) });
    expect(await checkRegistrationConfirmation("tok", "richtig-123", deps)).toEqual({
      ok: false,
      error: "INVALID_LINK",
    });
  });

  it("Konto inzwischen anders angelegt: kein zweites Konto", async () => {
    const deps = confirmDeps({ accountExists: vi.fn(async () => true) });
    expect(await checkRegistrationConfirmation("tok", "richtig-123", deps)).toEqual({
      ok: false,
      error: "ACCOUNT_EXISTS",
    });
  });
});
