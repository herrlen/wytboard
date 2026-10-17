import { TECH_LIMITS } from "@wytboard/shared";
import { describe, expect, it, vi } from "vitest";
import {
  handleFailedPasswordLogin,
  hasCredentialPassword,
  type LoginAccount,
} from "./no-password-link";
import { addressKey, allow } from "./rate-limit";

type AllowFn = (key: string, max: number, windowMs: number) => boolean;

function deps(account: LoginAccount | null, allowFn: AllowFn = () => true) {
  return {
    findAccount: vi.fn<(email: string) => Promise<LoginAccount | null>>(async () => account),
    allow: vi.fn<AllowFn>(allowFn),
    sendLink: vi.fn<(email: string) => Promise<void>>(async () => undefined),
  };
}

describe("handleFailedPasswordLogin", () => {
  it("Konto ohne Passwort → Anmeldelink an die normalisierte Adresse", async () => {
    const d = deps({ userId: "u1", hasPassword: false });
    expect(await handleFailedPasswordLogin("  Len@Example.COM ", d)).toBe("linkSent");
    expect(d.findAccount).toHaveBeenCalledWith("len@example.com");
    expect(d.sendLink).toHaveBeenCalledWith("len@example.com");
    expect(d.allow).toHaveBeenCalledWith(
      addressKey("no-password-link", "len@example.com"),
      TECH_LIMITS.noPasswordLinkMailsPerEmail,
      TECH_LIMITS.noPasswordLinkMailWindowMs,
    );
  });

  it("Konto mit Passwort → keine Mail, kein Zähler", async () => {
    const d = deps({ userId: "u1", hasPassword: true });
    expect(await handleFailedPasswordLogin("a@example.com", d)).toBe("hasPassword");
    expect(d.sendLink).not.toHaveBeenCalled();
    expect(d.allow).not.toHaveBeenCalled();
  });

  it("unbekannte oder leere Adresse → keine Mail", async () => {
    const d = deps(null);
    expect(await handleFailedPasswordLogin("niemand@example.com", d)).toBe("unknown");
    expect(await handleFailedPasswordLogin(undefined, d)).toBe("unknown");
    expect(d.sendLink).not.toHaveBeenCalled();
    expect(d.findAccount).toHaveBeenCalledTimes(1);
  });

  it("Limit je Adresse: höchstens eine Mail im Fenster, danach wieder", async () => {
    let now = 1_000_000;
    const window = TECH_LIMITS.noPasswordLinkMailWindowMs;
    const d = deps({ userId: "u1", hasPassword: false }, (key, max, ms) =>
      allow(key, max, ms, now),
    );
    const email = `limit-${Math.random()}@example.com`;
    expect(await handleFailedPasswordLogin(email, d)).toBe("linkSent");
    expect(await handleFailedPasswordLogin(email, d)).toBe("rateLimited");
    expect(await handleFailedPasswordLogin(email.toUpperCase(), d)).toBe("rateLimited");
    // Andere Adresse ist davon unberührt
    expect(await handleFailedPasswordLogin(`x${email}`, d)).toBe("linkSent");
    now += window - 1;
    expect(await handleFailedPasswordLogin(email, d)).toBe("rateLimited");
    now += 1;
    expect(await handleFailedPasswordLogin(email, d)).toBe("linkSent");
    expect(d.sendLink).toHaveBeenCalledTimes(3);
  });

  it("Grenzwerte stehen in limits.ts", () => {
    expect(TECH_LIMITS.noPasswordLinkMailsPerEmail).toBe(1);
    expect(TECH_LIMITS.noPasswordLinkMailWindowMs).toBe(15 * 60 * 1000);
  });
});

describe("hasCredentialPassword", () => {
  it("nur ein eigenes credential-Konto mit Hash zählt", () => {
    expect(hasCredentialPassword("u1", [])).toBe(false);
    expect(
      hasCredentialPassword("u1", [{ providerId: "google", accountId: "g-1", password: null }]),
    ).toBe(false);
    expect(
      hasCredentialPassword("u1", [{ providerId: "credential", accountId: "u1", password: null }]),
    ).toBe(false);
    expect(
      hasCredentialPassword("u1", [{ providerId: "credential", accountId: "u2", password: "h" }]),
    ).toBe(false);
    expect(
      hasCredentialPassword("u1", [
        { providerId: "google", accountId: "g-1" },
        { providerId: "credential", accountId: "u1", password: "hash" },
      ]),
    ).toBe(true);
  });
});
