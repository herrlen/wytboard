import { and, eq, isNotNull, ne, or } from "drizzle-orm";
import {
  aiKeyContext,
  createFieldCrypto,
  isLegacySealed,
  keyRingFromSecret,
  LEGACY_AI_KEY_PURPOSE,
  mergeKeyRings,
  openLegacy,
  parseKeyRing,
} from "@wytboard/shared/crypto";
import { createDb } from "./client.js";
import { account, workspace } from "./schema/index.js";

/*
 * Einmalige Sicherheits-Migration (SECURITY_AUDIT.md), idempotent:
 *  1. workspace.ai_key_encrypted: Altformat `v1.…` und Werte mit nicht aktivem Key neu
 *     verschlüsseln (aktiver Key aus ENCRYPTION_KEYS, AAD = Workspace).
 *  2. account: gespeicherte OAuth-Tokens (Google) leeren – wytboard braucht sie nicht.
 *
 * Aufruf im web-Container (dort liegen dieselben Env-Variablen):
 *   node /migrate/dist/migrate-secrets.js --dry-run                 zählt nur, ändert nichts
 *   node /migrate/dist/migrate-secrets.js --apply --backup-done     schreibt (eine Transaktion)
 * Ausgabe nur Zahlen und IDs, nie Werte. Erst nach einem frischen Datenbank-Backup ausführen.
 */

const args = new Set(process.argv.slice(2));
const apply = args.has("--apply");
if (apply === args.has("--dry-run")) {
  console.error("Aufruf: migrate-secrets --dry-run | --apply --backup-done");
  process.exit(2);
}
if (apply && !args.has("--backup-done")) {
  console.error("--apply nur mit --backup-done (vorher ein Datenbank-Backup ziehen)");
  process.exit(2);
}

const { DATABASE_URL, AUTH_SECRET, ENCRYPTION_KEYS } = process.env;
if (!DATABASE_URL || !AUTH_SECRET) {
  console.error("DATABASE_URL und AUTH_SECRET müssen gesetzt sein");
  process.exit(2);
}

const fromSecret = keyRingFromSecret(AUTH_SECRET);
const ring = ENCRYPTION_KEYS?.trim()
  ? mergeKeyRings(parseKeyRing(ENCRYPTION_KEYS), fromSecret)
  : fromSecret;
const box = createFieldCrypto(ring);
console.log(
  `Aktiver Key: ${ring.active}${ring.active === "auth" ? " (ENCRYPTION_KEYS fehlt – nur Altformat wird gehoben)" : ""}`,
);

function decryptOrNull(value: string, context: string): string | null {
  try {
    return box.decrypt(value, context);
  } catch {
    return null;
  }
}

const db = createDb(DATABASE_URL, { max: 1 });

try {
  await db.transaction(async (tx) => {
    // 1. KI-Schlüssel
    const rows = await tx
      .select({ id: workspace.id, value: workspace.aiKeyEncrypted })
      .from(workspace)
      .where(isNotNull(workspace.aiKeyEncrypted));
    let current = 0;
    let lifted = 0;
    const unreadable: string[] = [];
    for (const row of rows) {
      const value = row.value as string;
      if (box.isCurrent(value)) {
        current++;
        continue;
      }
      const plain = isLegacySealed(value)
        ? openLegacy(value, AUTH_SECRET, LEGACY_AI_KEY_PURPOSE)
        : decryptOrNull(value, aiKeyContext(row.id));
      if (plain === null) {
        unreadable.push(row.id);
        continue;
      }
      lifted++;
      if (apply) {
        await tx
          .update(workspace)
          .set({ aiKeyEncrypted: box.encrypt(plain, aiKeyContext(row.id)) })
          .where(and(eq(workspace.id, row.id), eq(workspace.aiKeyEncrypted, value)));
      }
    }
    console.log(
      `KI-Schlüssel: ${rows.length} gesamt, ${current} aktuell, ${lifted} ${apply ? "neu verschlüsselt" : "würden neu verschlüsselt"}, ${unreadable.length} unlesbar`,
    );
    if (unreadable.length) console.log(`  unlesbar (Workspace-IDs): ${unreadable.join(", ")}`);

    // 2. OAuth-Tokens fremder Anbieter
    const withTokens = or(
      isNotNull(account.accessToken),
      isNotNull(account.refreshToken),
      isNotNull(account.idToken),
    );
    const tokenRows = await tx
      .select({ id: account.id })
      .from(account)
      .where(and(ne(account.providerId, "credential"), withTokens));
    if (apply && tokenRows.length) {
      await tx
        .update(account)
        .set({ accessToken: null, refreshToken: null, idToken: null })
        .where(and(ne(account.providerId, "credential"), withTokens));
    }
    console.log(
      `OAuth-Konten mit Tokens: ${tokenRows.length} ${apply ? "geleert" : "würden geleert"}`,
    );
  });
  console.log(apply ? "Fertig." : "Dry-Run – nichts geändert.");
} catch (error) {
  console.error("Abgebrochen, nichts geändert:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
