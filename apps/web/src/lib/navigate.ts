/**
 * Nach der Anmeldung weiter: App-Seiten über den Router, API-Ziele (die OAuth-Anfrage eines
 * Connectors, ADR-008) als echte Navigation – dorthin führt kein RSC-Abruf.
 */
export function continueTo(next: string, replace: (path: string) => void): void {
  if (next.startsWith("/api/")) window.location.assign(next);
  else replace(next);
}
