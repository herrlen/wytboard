import { hashPassword as legacyScrypt } from "better-auth/crypto";
import { describe, expect, it, vi } from "vitest";
import { passwordHasher, rehashIfNeeded } from "./password-hash";

describe("Passwort-Hashing", () => {
  it("neue Hashes sind Argon2id und prüfbar", async () => {
    const hash = await passwordHasher.hash("ein-gutes-passwort");
    expect(hash).toMatch(/^\$argon2id\$/);
    expect(await passwordHasher.verify({ hash, password: "ein-gutes-passwort" })).toBe(true);
    expect(await passwordHasher.verify({ hash, password: "falsch-falsch" })).toBe(false);
  });

  it("alte scrypt-Hashes von Better Auth bleiben gültig", async () => {
    const hash = await legacyScrypt("altes-passwort-1");
    expect(await passwordHasher.verify({ hash, password: "altes-passwort-1" })).toBe(true);
    expect(await passwordHasher.verify({ hash, password: "falsch-falsch" })).toBe(false);
  });

  it("hasht scrypt nach erfolgreicher Anmeldung auf Argon2id um", async () => {
    const updateHash = vi.fn(async () => {});
    const old = await legacyScrypt("altes-passwort-1");
    const done = await rehashIfNeeded("u1", "altes-passwort-1", {
      currentHash: async () => old,
      updateHash,
    });
    expect(done).toBe(true);
    expect(updateHash).toHaveBeenCalledWith("u1", expect.stringMatching(/^\$argon2id\$/));
  });

  it("lässt aktuelle Hashes, fehlende Konten und falsche Passwörter in Ruhe", async () => {
    const updateHash = vi.fn(async () => {});
    const current = await passwordHasher.hash("ein-gutes-passwort");
    expect(
      await rehashIfNeeded("u1", "ein-gutes-passwort", {
        currentHash: async () => current,
        updateHash,
      }),
    ).toBe(false);
    expect(await rehashIfNeeded("u1", "x", { currentHash: async () => null, updateHash })).toBe(
      false,
    );
    const old = await legacyScrypt("altes-passwort-1");
    expect(await rehashIfNeeded("u1", "falsch", { currentHash: async () => old, updateHash })).toBe(
      false,
    );
    expect(updateHash).not.toHaveBeenCalled();
  });
});
