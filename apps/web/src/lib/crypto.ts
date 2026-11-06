import {
  createFieldCrypto,
  keyRingFromSecret,
  mergeKeyRings,
  parseKeyRing,
  type FieldCrypto,
} from "@wytboard/shared/crypto";
import { env } from "./env";

export { hashToken, randomToken, safeEqual } from "@wytboard/shared/crypto";

let instance: FieldCrypto | undefined;

/**
 * Feldverschlüsselung der Web-App (SECURITY.md). Aktiv ist der erste Key aus `ENCRYPTION_KEYS`;
 * der aus `AUTH_SECRET` abgeleitete Übergangs-Key (keyId `auth`) bleibt zum Lesen dabei, bis
 * `migrate-secrets` alle Werte neu verschlüsselt hat. Ohne `ENCRYPTION_KEYS` ist er der aktive.
 * Erst beim ersten Aufruf gebaut: Beim `next build` gibt es keine Secrets.
 */
export function fieldCrypto(): FieldCrypto {
  instance ??= createFieldCrypto(
    env.ENCRYPTION_KEYS
      ? mergeKeyRings(parseKeyRing(env.ENCRYPTION_KEYS), keyRingFromSecret(env.AUTH_SECRET))
      : keyRingFromSecret(env.AUTH_SECRET),
  );
  return instance;
}
