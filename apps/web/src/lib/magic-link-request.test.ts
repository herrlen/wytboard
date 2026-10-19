import { describe, expect, it, vi } from "vitest";
import { TECH_LIMITS } from "@wytboard/shared";
import { handleMagicLinkRequest, registerUrl, type MagicLinkDeps } from "./magic-link-request";
import { addressKey, allow } from "./rate-limit";

const APP = "https://app.example.test";

function deps(overrides: Partial<MagicLinkDeps> = {}) {
  return {
    accountExists: vi.fn(async () => false),
    allow: vi.fn(() => true),
    sendLink: vi.fn(async () => {}),
    sendNoAccountMail: vi.fn(async () => {}),
    ...overrides,
  } satisfies MagicLinkDeps;
}

describe("registerUrl", () => {
  it("Adresse im Fragment, Rücksprungziel geprüft in der Query", () => {
    expect(registerUrl(APP, "ada@firma.example", "/")).toBe(
      `${APP}/registrieren#email=ada%40firma.example`,
    );
    expect(registerUrl(APP, "ada@firma.example", "/invite/xyz")).toBe(
      `${APP}/registrieren?next=%2Finvite%2Fxyz#email=ada%40firma.example`,
    );
    // Fremde Ziele fallen weg (safeNext)
    expect(registerUrl(APP, "a@b.example", "https://evil.example")).toBe(
      `${APP}/registrieren#email=a%40b.example`,
    );
  });
});

describe("handleMagicLinkRequest", () => {
  it("Konto vorhanden → Anmeldelink, kein Hinweis, kein Zähler", async () => {
    const d = deps({ accountExists: vi.fn(async () => true) });
    expect(await handleMagicLinkRequest(" Ada@Firma.Example ", "/", APP, d)).toBe("linkSent");
    expect(d.accountExists).toHaveBeenCalledWith("ada@firma.example");
    expect(d.sendLink).toHaveBeenCalledOnce();
    expect(d.sendNoAccountMail).not.toHaveBeenCalled();
    expect(d.allow).not.toHaveBeenCalled();
  });

  it("Kein Konto → kein Anmeldelink, sondern Hinweis mit Link zur Registrierung", async () => {
    const d = deps();
    expect(await handleMagicLinkRequest("neu@firma.example", "/invite/abc", APP, d)).toBe(
      "noAccountMail",
    );
    expect(d.sendLink).not.toHaveBeenCalled();
    expect(d.sendNoAccountMail).toHaveBeenCalledWith(
      "neu@firma.example",
      `${APP}/registrieren?next=%2Finvite%2Fabc#email=neu%40firma.example`,
    );
    expect(d.allow).toHaveBeenCalledWith(
      addressKey("magic-no-account", "neu@firma.example"),
      TECH_LIMITS.noAccountMailsPerEmail,
      TECH_LIMITS.authAttemptWindowMs,
    );
  });

  it("Hinweis höchstens einmal je Adresse im Zeitfenster", async () => {
    const email = `limit-${Date.now()}@firma.example`;
    const d = deps({ allow: (key, max, windowMs) => allow(key, max, windowMs) });
    expect(await handleMagicLinkRequest(email, "/", APP, d)).toBe("noAccountMail");
    expect(await handleMagicLinkRequest(email, "/", APP, d)).toBe("noAccountRateLimited");
    expect(d.sendNoAccountMail).toHaveBeenCalledOnce();
    expect(d.sendLink).not.toHaveBeenCalled();
  });
});
