/**
 * Autor-Namen für Stickies. Im Board-Dokument steht nur die ID (DSGVO); den Namen liefert die
 * Mitgliederliste des Workspaces, für Gäste die Präsenz (nur solange sie online sind).
 */
export interface AuthorSources {
  self: { id: string; name: string };
  /** Mitglieder des Workspaces (ID → Name); null für Gäste – sie sehen nur, wer online ist */
  members: Readonly<Record<string, string>> | null;
  /** Personen, die gerade auf dem Board sind */
  online: () => readonly { id: string; name: string }[];
  labels: { guest: string; former: string };
}

export function createAuthorResolver(sources: AuthorSources): (id: string) => string | null {
  return (id) => {
    // Die Mitgliederliste kommt frisch aus der Datenbank – sie hat Vorrang vor der Sitzung
    const member = sources.members?.[id];
    if (member) return member;
    if (id === sources.self.id) return sources.self.name;
    const peer = sources.online().find((p) => p.id === id);
    if (peer?.name) return peer.name;
    if (id.startsWith("guest:")) return sources.labels.guest;
    // Mitglieder kennen alle Konten des Workspaces: fehlt eine ID, ist die Person nicht mehr dabei
    return sources.members ? sources.labels.former : null;
  };
}
