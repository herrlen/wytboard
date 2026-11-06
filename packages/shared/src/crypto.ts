import {
  argon2,
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

/**
 * Zentrales Krypto-Modul (SECURITY.md). Nur serverseitig importieren (`@wytboard/shared/crypto`),
 * nie im Browser. Nur Bausteine aus `node:crypto`, keine eigene Konstruktion:
 *
 * - Feldverschlüsselung: AES-256-GCM, 96-Bit-Nonce je Vorgang, AAD = Format + keyId + Kontext
 *   (z. B. `workspace.ai_key:<id>`), Ergebnis `v1:<keyId>:<base64url(nonce ‖ ciphertext ‖ tag)>`
 * - Schlüssel: Master-Keys aus `ENCRYPTION_KEYS` (erster = aktiv, weitere nur zum Entschlüsseln),
 *   ein Daten-Key je Zweck per HKDF-SHA256
 * - Passwörter: Argon2id (m = 64 MiB, t = 3, p = 1) im PHC-Format
 */

const FORMAT = "v1";
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const HKDF_SALT = "wytboard";
const KEY_ID = /^[A-Za-z0-9_-]{1,32}$/;

type Purpose = "fields" | "blind_index";

export interface KeyRing {
  /** keyId, mit dem neu verschlüsselt wird */
  readonly active: string;
  /** keyId → Master-Key (32 Byte) */
  readonly keys: ReadonlyMap<string, Buffer>;
}

/**
 * `ENCRYPTION_KEYS` lesen: `k2:<base64>,k1:<base64>` – je 32 zufällige Byte
 * (`openssl rand -base64 32`), der erste Eintrag ist aktiv. Fehler nennen nie einen Wert.
 */
export function parseKeyRing(spec: string): KeyRing {
  const keys = new Map<string, Buffer>();
  let active: string | undefined;
  for (const entry of spec
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean)) {
    const at = entry.indexOf(":");
    const id = entry.slice(0, at);
    if (at < 1 || !KEY_ID.test(id)) throw new Error("ENCRYPTION_KEYS: ungültige keyId");
    if (keys.has(id)) throw new Error(`ENCRYPTION_KEYS: keyId ${id} doppelt`);
    const key = Buffer.from(
      entry
        .slice(at + 1)
        .replaceAll("-", "+")
        .replaceAll("_", "/"),
      "base64",
    );
    if (key.length !== KEY_BYTES) throw new Error(`ENCRYPTION_KEYS: ${id} ist keine 32 Byte lang`);
    keys.set(id, key);
    active ??= id;
  }
  if (!active) throw new Error("ENCRYPTION_KEYS: leer");
  return { active, keys };
}

/**
 * Übergang, solange `ENCRYPTION_KEYS` nicht gesetzt ist: ein Master-Key per HKDF aus einem
 * Server-Secret (keyId `auth`). Format, AAD und Rotation funktionieren damit schon; ein Wechsel
 * des Secrets erfordert dann aber ein Neu-Verschlüsseln vorher (SECURITY.md, Rotation).
 */
export function keyRingFromSecret(secret: string, id = "auth"): KeyRing {
  const master = Buffer.from(
    hkdfSync("sha256", secret, HKDF_SALT, "wytboard:master:v1", KEY_BYTES),
  );
  return { active: id, keys: new Map([[id, master]]) };
}

/** Beide zusammen: ENCRYPTION_KEYS (aktiv) plus der Übergangs-Key zum Lesen alter Werte. */
export function mergeKeyRings(primary: KeyRing, ...readOnly: KeyRing[]): KeyRing {
  const keys = new Map(primary.keys);
  for (const ring of readOnly) {
    for (const [id, key] of ring.keys) if (!keys.has(id)) keys.set(id, key);
  }
  return { active: primary.active, keys };
}

function dataKey(master: Buffer, purpose: Purpose): Buffer {
  return Buffer.from(hkdfSync("sha256", master, HKDF_SALT, `wytboard:${purpose}:v1`, KEY_BYTES));
}

function aad(keyId: string, context: string): Buffer {
  if (!context) throw new Error("Krypto: Kontext fehlt");
  return Buffer.from(`${FORMAT}:${keyId}:${context}`, "utf8");
}

export interface FieldCrypto {
  /** Verschlüsselt mit dem aktiven Key. `context` bindet den Wert an Tabelle, Spalte und Zeile. */
  encrypt(plaintext: string, context: string): string;
  /** Wirft bei falschem Kontext, unbekanntem Key, Manipulation oder fremdem Format. */
  decrypt(ciphertext: string, context: string): string;
  /** true, wenn der Wert im aktuellen Format mit dem aktiven Key vorliegt (sonst neu verschlüsseln). */
  isCurrent(ciphertext: string): boolean;
  /** Blind Index für suchbare verschlüsselte Felder: HMAC-SHA256 über den normalisierten Wert. */
  blindIndex(value: string, field: string): string;
}

export function createFieldCrypto(ring: KeyRing): FieldCrypto {
  const master = (id: string): Buffer => {
    const key = ring.keys.get(id);
    if (!key) throw new Error(`Krypto: unbekannte keyId ${id}`);
    return key;
  };

  return {
    encrypt(plaintext, context) {
      const keyId = ring.active;
      const nonce = randomBytes(NONCE_BYTES);
      const cipher = createCipheriv("aes-256-gcm", dataKey(master(keyId), "fields"), nonce, {
        authTagLength: TAG_BYTES,
      });
      cipher.setAAD(aad(keyId, context));
      const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
      const payload = Buffer.concat([nonce, data, cipher.getAuthTag()]).toString("base64url");
      return `${FORMAT}:${keyId}:${payload}`;
    },

    decrypt(ciphertext, context) {
      const [format, keyId, payload, extra] = ciphertext.split(":");
      if (format !== FORMAT || !keyId || !payload || extra !== undefined) {
        throw new Error("Krypto: unbekanntes Format");
      }
      const raw = Buffer.from(payload, "base64url");
      if (raw.length < NONCE_BYTES + TAG_BYTES) throw new Error("Krypto: zu kurz");
      const decipher = createDecipheriv(
        "aes-256-gcm",
        dataKey(master(keyId), "fields"),
        raw.subarray(0, NONCE_BYTES),
        { authTagLength: TAG_BYTES },
      );
      decipher.setAAD(aad(keyId, context));
      decipher.setAuthTag(raw.subarray(raw.length - TAG_BYTES));
      return Buffer.concat([
        decipher.update(raw.subarray(NONCE_BYTES, raw.length - TAG_BYTES)),
        decipher.final(),
      ]).toString("utf8");
    },

    isCurrent(ciphertext) {
      return ciphertext.startsWith(`${FORMAT}:${ring.active}:`);
    },

    blindIndex(value, field) {
      return createHmac("sha256", dataKey(master(ring.active), "blind_index"))
        .update(`${field}:${value.normalize("NFC").trim().toLowerCase()}`)
        .digest("hex");
    },
  };
}

/**
 * Altformat bis November 2026 (`secret-box.ts`): `v1.<base64url(iv | tag | daten)>`, Key per
 * HKDF(Secret, Salt „wytboard“, Info = Zweck), ohne AAD und ohne keyId. Nur noch lesen –
 * `migrate-secrets` hebt solche Werte auf das neue Format. null bei jedem Fehler.
 */
export function openLegacy(sealed: string, secret: string, purpose: string): string | null {
  const [version, body, extra] = sealed.split(".");
  if (version !== "v1" || !body || extra !== undefined) return null;
  try {
    const raw = Buffer.from(body, "base64url");
    const key = Buffer.from(hkdfSync("sha256", secret, HKDF_SALT, purpose, KEY_BYTES));
    const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, NONCE_BYTES), {
      authTagLength: TAG_BYTES,
    });
    decipher.setAuthTag(raw.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES));
    return Buffer.concat([
      decipher.update(raw.subarray(NONCE_BYTES + TAG_BYTES)),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}

/** Ist das ein Wert im Altformat von `openLegacy`? */
export const isLegacySealed = (value: string): boolean => /^v1\.[A-Za-z0-9_-]+$/.test(value);

/** Zufälliges Token (Standard 32 Byte = 256 Bit), base64url. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** SHA-256 eines Tokens (hex) – in der Datenbank steht nur dieser Wert. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Konstantzeit-Vergleich zweier Zeichenketten (Signaturen, Tokens). */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/* ---------------------------------- Passwörter ---------------------------------- */

/** OWASP Password Storage Cheat Sheet, obere Empfehlung: m = 64 MiB, t = 3, p = 1 */
export const ARGON2_PARAMS = { memory: 65536, passes: 3, parallelism: 1 } as const;
const ARGON2_TAG = 32;
const ARGON2_SALT = 16;
const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

function runArgon2(
  password: string,
  salt: Buffer,
  params: { memory: number; passes: number; parallelism: number },
  tagLength: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      "argon2id",
      {
        message: Buffer.from(password.normalize("NFC"), "utf8"),
        nonce: salt,
        tagLength,
        ...params,
      },
      (error, result) => (error ? reject(error) : resolve(Buffer.from(result))),
    );
  });
}

const b64 = (buffer: Buffer) => buffer.toString("base64").replace(/=+$/, "");

/** Argon2id-Hash im PHC-Format `$argon2id$v=19$m=…,t=…,p=…$<salt>$<hash>`. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(ARGON2_SALT);
  const hash = await runArgon2(password, salt, ARGON2_PARAMS, ARGON2_TAG);
  const { memory, passes, parallelism } = ARGON2_PARAMS;
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${b64(salt)}$${b64(hash)}`;
}

export const isArgon2idHash = (hash: string): boolean => PHC.test(hash);

/** Prüft ein Passwort gegen einen Argon2id-Hash (Konstantzeit). false bei fremdem Format. */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const match = PHC.exec(hash);
  if (!match) return false;
  const [, m, t, p, salt, expected] = match as unknown as [
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  const params = { memory: Number(m), passes: Number(t), parallelism: Number(p) };
  // Schutz vor präparierten Hashes, die den Server mit riesigen Parametern lahmlegen
  if (params.memory > 1 << 20 || params.passes > 10 || params.parallelism > 8) return false;
  const want = Buffer.from(expected, "base64");
  if (want.length < 16 || want.length > 64) return false;
  const got = await runArgon2(password, Buffer.from(salt, "base64"), params, want.length);
  return timingSafeEqual(got, want);
}

/** true, wenn der Hash kein Argon2id ist oder schwächere Parameter als heute hat. */
export function needsRehash(hash: string): boolean {
  const match = PHC.exec(hash);
  if (!match) return true;
  return (
    Number(match[1]) < ARGON2_PARAMS.memory ||
    Number(match[2]) < ARGON2_PARAMS.passes ||
    Number(match[3]) !== ARGON2_PARAMS.parallelism
  );
}

/* ------------------------------- Kontexte (AAD) -------------------------------- */

/** Kontext des Anthropic-Schlüssels eines Workspaces (`workspace.ai_key_encrypted`) */
export const aiKeyContext = (workspaceId: string): string => `workspace.ai_key:${workspaceId}`;
/** Zweck im Altformat (bis November 2026, Key aus AUTH_SECRET) – nur noch zum Lesen */
export const LEGACY_AI_KEY_PURPOSE = "ai-api-key";
