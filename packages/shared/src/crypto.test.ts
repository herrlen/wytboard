import { createCipheriv, hkdfSync, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  aiKeyContext,
  createFieldCrypto,
  hashPassword,
  hashToken,
  isArgon2idHash,
  isLegacySealed,
  keyRingFromSecret,
  mergeKeyRings,
  needsRehash,
  openLegacy,
  parseKeyRing,
  randomToken,
  safeEqual,
  verifyPassword,
} from "./crypto.js";

const key = () => randomBytes(32).toString("base64");
const CONTEXT = aiKeyContext("6f1c7d4e-3b9a-4f5e-8c1d-2a3b4c5d6e7f");

/** Altes `seal` aus apps/web/src/lib/secret-box.ts (bis November 2026), nur für den Test. */
function legacySeal(plain: string, secret: string, purpose: string): string {
  const iv = randomBytes(12);
  const k = Buffer.from(hkdfSync("sha256", secret, "wytboard", purpose, 32));
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1.${Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url")}`;
}

describe("Feldverschlüsselung", () => {
  const ring = parseKeyRing(`k1:${key()}`);
  const box = createFieldCrypto(ring);

  it("Roundtrip im Format v1:<keyId>:<payload>", () => {
    const sealed = box.encrypt("sk-ant-geheim", CONTEXT);
    expect(sealed).toMatch(/^v1:k1:[A-Za-z0-9_-]+$/);
    expect(sealed).not.toContain("geheim");
    expect(box.decrypt(sealed, CONTEXT)).toBe("sk-ant-geheim");
    expect(box.isCurrent(sealed)).toBe(true);
  });

  it("neue Nonce bei gleichem Klartext", () => {
    expect(box.encrypt("x", CONTEXT)).not.toBe(box.encrypt("x", CONTEXT));
  });

  it("erkennt Manipulation (Tag-Fehler)", () => {
    const sealed = box.encrypt("sk-ant-geheim", CONTEXT);
    const payload = sealed.split(":")[2]!;
    const raw = Buffer.from(payload, "base64url");
    raw[14] = raw[14]! ^ 1;
    expect(() => box.decrypt(`v1:k1:${raw.toString("base64url")}`, CONTEXT)).toThrow();
    expect(() => box.decrypt("kaputt", CONTEXT)).toThrow();
    expect(() => box.decrypt("v1:k1:", CONTEXT)).toThrow();
  });

  it("falscher Kontext (andere Zeile oder Spalte) schlägt fehl", () => {
    const sealed = box.encrypt("sk-ant-geheim", CONTEXT);
    expect(() => box.decrypt(sealed, "workspace.ai_key:anderer-workspace")).toThrow();
    expect(() => box.decrypt(sealed, "")).toThrow();
  });

  it("keyId lässt sich nicht umschreiben (gehört zur AAD)", () => {
    const k = key();
    const two = createFieldCrypto(parseKeyRing(`a:${k},b:${k}`));
    const sealed = two.encrypt("geheim", CONTEXT);
    expect(() => two.decrypt(sealed.replace("v1:a:", "v1:b:"), CONTEXT)).toThrow();
  });

  it("Rotation: alter keyId bleibt lesbar, neu verschlüsselt wird mit dem aktiven", () => {
    const old = key();
    const before = createFieldCrypto(parseKeyRing(`k1:${old}`)).encrypt("geheim", CONTEXT);
    const rotated = createFieldCrypto(parseKeyRing(`k2:${key()},k1:${old}`));
    expect(rotated.decrypt(before, CONTEXT)).toBe("geheim");
    expect(rotated.isCurrent(before)).toBe(false);
    expect(rotated.encrypt("geheim", CONTEXT)).toMatch(/^v1:k2:/);
  });

  it("unbekannter keyId schlägt fehl", () => {
    const sealed = createFieldCrypto(parseKeyRing(`k9:${key()}`)).encrypt("geheim", CONTEXT);
    expect(() => box.decrypt(sealed, CONTEXT)).toThrow(/keyId/);
  });

  it("Übergangs-Key aus dem Server-Secret, zusammen mit ENCRYPTION_KEYS", () => {
    const secret = "s".repeat(40);
    const fromSecret = createFieldCrypto(keyRingFromSecret(secret));
    const sealed = fromSecret.encrypt("geheim", CONTEXT);
    expect(sealed).toMatch(/^v1:auth:/);
    const merged = createFieldCrypto(
      mergeKeyRings(parseKeyRing(`k1:${key()}`), keyRingFromSecret(secret)),
    );
    expect(merged.decrypt(sealed, CONTEXT)).toBe("geheim");
    expect(merged.isCurrent(sealed)).toBe(false);
  });

  it("Blind Index: deterministisch, normalisiert, je Feld verschieden", () => {
    expect(box.blindIndex(" Len@Firma.de ", "user.email")).toBe(
      box.blindIndex("len@firma.de", "user.email"),
    );
    expect(box.blindIndex("len@firma.de", "user.email")).not.toBe(
      box.blindIndex("len@firma.de", "x"),
    );
    expect(box.blindIndex("a", "f")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("ENCRYPTION_KEYS", () => {
  it("erster Eintrag ist aktiv, base64 und base64url gehen", () => {
    const raw = randomBytes(32);
    const ring = parseKeyRing(` k2:${raw.toString("base64url")} , k1:${key()} `);
    expect(ring.active).toBe("k2");
    expect(ring.keys.get("k2")).toEqual(raw);
    expect(ring.keys.size).toBe(2);
  });

  it("lehnt kaputte Angaben ab, ohne Werte zu nennen", () => {
    const short = randomBytes(16).toString("base64");
    expect(() => parseKeyRing("")).toThrow(/leer/);
    expect(() => parseKeyRing(`k1:${short}`)).toThrow(/32 Byte/);
    expect(() => parseKeyRing(`k1:${short}`)).not.toThrow(new RegExp(short.slice(0, 8)));
    expect(() => parseKeyRing(`:${key()}`)).toThrow(/keyId/);
    expect(() => parseKeyRing(`k:1:${key()}`)).toThrow();
    const k = key();
    expect(() => parseKeyRing(`k1:${k},k1:${k}`)).toThrow(/doppelt/);
  });
});

describe("Altformat (secret-box)", () => {
  const secret = "test-secret-test-secret-test-secret-xx";

  it("liest alte Werte, lehnt Manipulation und falschen Zweck ab", () => {
    const sealed = legacySeal("sk-ant-alt", secret, "ai-api-key");
    expect(isLegacySealed(sealed)).toBe(true);
    expect(openLegacy(sealed, secret, "ai-api-key")).toBe("sk-ant-alt");
    expect(openLegacy(sealed, secret, "anderer-zweck")).toBeNull();
    expect(openLegacy(sealed, `${secret}-x`, "ai-api-key")).toBeNull();
    expect(openLegacy("kaputt", secret, "ai-api-key")).toBeNull();
  });

  it("neues Format gilt nicht als Altformat", () => {
    const sealed = createFieldCrypto(parseKeyRing(`k1:${key()}`)).encrypt("x", CONTEXT);
    expect(isLegacySealed(sealed)).toBe(false);
  });
});

describe("Tokens", () => {
  it("256 Bit Zufall, Hash statt Klartext, Konstantzeit-Vergleich", () => {
    const t = randomToken();
    expect(Buffer.from(t, "base64url")).toHaveLength(32);
    expect(randomToken()).not.toBe(t);
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(safeEqual(hashToken(t), hashToken(t))).toBe(true);
    expect(safeEqual(hashToken(t), hashToken(`${t}x`))).toBe(false);
    expect(safeEqual("a", "ab")).toBe(false);
  });
});

// Four Argon2id runs at 64 MiB take more than vitest's 5 s on a shared CI runner.
describe("Passwörter (Argon2id)", { timeout: 30_000 }, () => {
  it("hasht im PHC-Format und prüft", async () => {
    const hash = await hashPassword("richtig-langes-passwort");
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=1\$/);
    expect(isArgon2idHash(hash)).toBe(true);
    expect(needsRehash(hash)).toBe(false);
    expect(await verifyPassword("richtig-langes-passwort", hash)).toBe(true);
    expect(await verifyPassword("falsches-passwort", hash)).toBe(false);
    expect(await hashPassword("richtig-langes-passwort")).not.toBe(hash);
  });

  it("alte scrypt-Hashes brauchen einen Rehash und gelten hier nicht", async () => {
    const scrypt = `${"a".repeat(32)}:${"b".repeat(128)}`;
    expect(isArgon2idHash(scrypt)).toBe(false);
    expect(needsRehash(scrypt)).toBe(true);
    expect(await verifyPassword("x", scrypt)).toBe(false);
  });

  it("schwächere Parameter brauchen einen Rehash, riesige werden abgelehnt", async () => {
    const hash = await hashPassword("pw-pw-pw-pw");
    expect(needsRehash(hash.replace("m=65536", "m=19456"))).toBe(true);
    expect(await verifyPassword("pw-pw-pw-pw", hash.replace("m=65536", "m=99999999"))).toBe(false);
  });
});
