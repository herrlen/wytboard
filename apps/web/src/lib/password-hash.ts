import { verifyPassword as verifyLegacyScrypt } from "better-auth/crypto";
import { hashPassword, isArgon2idHash, needsRehash, verifyPassword } from "@wytboard/shared/crypto";

/**
 * Passwort-Hashing für Better Auth (`emailAndPassword.password`): neue Hashes Argon2id
 * (SECURITY.md). Konten aus der Zeit davor tragen Better Auths scrypt-Hash (`salt:key`, hex) –
 * die bleiben gültig und werden bei der nächsten erfolgreichen Anmeldung neu gehasht.
 */
export const passwordHasher = {
  hash: (password: string) => hashPassword(password),
  verify: ({ hash, password }: { hash: string; password: string }) =>
    isArgon2idHash(hash) ? verifyPassword(password, hash) : verifyLegacyScrypt({ hash, password }),
};

interface RehashDeps {
  /** Hash des Passwort-Kontos der Person (providerId „credential“) */
  currentHash(userId: string): Promise<string | null | undefined>;
  updateHash(userId: string, hash: string): Promise<void>;
}

/**
 * Nach erfolgreicher Passwort-Anmeldung: veraltete Hashes (scrypt, schwächere Parameter) durch
 * Argon2id ersetzen. Das Passwort ist zu diesem Zeitpunkt schon geprüft.
 */
export async function rehashIfNeeded(
  userId: string,
  password: string,
  deps: RehashDeps,
): Promise<boolean> {
  const current = await deps.currentHash(userId);
  if (!current || !needsRehash(current)) return false;
  // Nur ersetzen, was wirklich zu diesem Passwort gehört
  if (!(await passwordHasher.verify({ hash: current, password }))) return false;
  await deps.updateHash(userId, await hashPassword(password));
  return true;
}
