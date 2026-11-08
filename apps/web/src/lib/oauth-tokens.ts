/**
 * Tokens fremder Anbieter (Google-Login) braucht wytboard nach der Anmeldung nicht: kein Zugriff
 * auf Google-APIs, keine Token-Erneuerung. Deshalb gar nicht erst speichern (K3, SECURITY.md) –
 * was nicht in der Datenbank steht, steht in keinem Dump. Better Auth ruft das vor jedem Anlegen
 * und Ändern eines Kontos auf; Passwort-Konten haben diese Felder ohnehin nicht.
 */
export function withoutOAuthTokens<T extends Record<string, unknown>>(account: T): T {
  const copy: Record<string, unknown> = { ...account };
  for (const field of ["accessToken", "refreshToken", "idToken"] as const) {
    if (field in copy) copy[field] = null;
  }
  return copy as T;
}
