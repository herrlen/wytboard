/**
 * Plan-Limits – einzige Quelle der Wahrheit (CLAUDE.md, Regel 2).
 * Werte nach docs/KONZEPT.md §3. `null` heißt: unbegrenzt.
 */
export const PLANS = ["free", "pro", "team", "business"] as const;
export type Plan = (typeof PLANS)[number];

export interface PlanLimits {
  /** Bearbeitbare Boards je Workspace */
  editableBoards: number | null;
  /** KI-Credits pro Monat; `null` = individuell vereinbart */
  aiCreditsPerMonth: number | null;
  /** Aufbewahrung von Board-Versionen in Tagen; 0 = keine Versionen */
  versionRetentionDays: number | null;
  /** Gäste ohne Account per Share-Link (Entscheidung Sprint 3: alle Pläne) */
  guests: boolean;
  /** Share-Links mit Passwort und Ablaufdatum */
  passwordLinks: boolean;
  pdfExport: boolean;
  mcp: boolean;
  sso: boolean;
  auditLog: boolean;
}

export const PLAN_LIMITS: Readonly<Record<Plan, Readonly<PlanLimits>>> = {
  free: {
    editableBoards: 3,
    aiCreditsPerMonth: 10,
    versionRetentionDays: 0,
    guests: true,
    passwordLinks: false,
    pdfExport: false,
    mcp: false,
    sso: false,
    auditLog: false,
  },
  pro: {
    editableBoards: null,
    aiCreditsPerMonth: 200,
    versionRetentionDays: 30,
    guests: true,
    passwordLinks: false,
    pdfExport: true,
    mcp: false,
    sso: false,
    auditLog: false,
  },
  team: {
    editableBoards: null,
    aiCreditsPerMonth: 500,
    versionRetentionDays: 365,
    guests: true,
    passwordLinks: true,
    pdfExport: true,
    mcp: true,
    sso: false,
    auditLog: false,
  },
  business: {
    editableBoards: null,
    aiCreditsPerMonth: null,
    versionRetentionDays: 365,
    guests: true,
    passwordLinks: true,
    pdfExport: true,
    mcp: true,
    sso: true,
    auditLog: true,
  },
};

/** Technische Limits, unabhängig vom Plan. */
export const TECH_LIMITS = {
  /** Maximale Größe eines Asset-Uploads in Bytes */
  assetMaxBytes: 20 * 1024 * 1024,
  /**
   * Speicher je Workspace in Bytes: Bilder (asset.size) plus gespeicherte Versionen. Darüber gehen
   * keine Uploads und keine neuen Versionen mehr (Schutz der gemeinsamen Platte, alle Pläne).
   */
  workspaceStorageMaxBytes: 2 * 1024 * 1024 * 1024,
  /** Bild-Uploads je Person und Minute */
  assetUploadsPerMinute: 30,
  boardTitleMaxLength: 120,
  workspaceNameMaxLength: 80,
  folderNameMaxLength: 80,
  /** Einladungen pro Absenden */
  invitesPerRequest: 20,
  /** Gültigkeit einer Einladung in Tagen */
  invitationTtlDays: 7,
  /** Endgültiges Löschen aus dem Papierkorb nach Tagen (KONZEPT §7) */
  trashRetentionDays: 30,
  /** Lebensdauer eines Sync-Tickets in Sekunden (KONZEPT §4.5) */
  syncTicketTtlSeconds: 60,
  /** Eigene Vorlagen je Workspace (Startvorlagen sind für alle Pläne frei, Entscheidung Sprint 4) */
  workspaceTemplatesMax: 100,
  /** Maximale Anzahl Formen pro Einfügen aus der Zwischenablage */
  clipboardMaxShapes: 5000,
  /** Zeichen pro Text, Sticky oder Formbeschriftung */
  textMaxLength: 10_000,
  /** Zeichen im Namen eines Frames (auch Kanban-Spalten) */
  frameNameMaxLength: 120,
  /** Zeichen in der Beschriftung eines Pfeils */
  connectorLabelMaxLength: 200,
  /** Spalten eines Kanban-Boards */
  kanbanMaxColumns: 12,
  /** Zeichen eines Mermaid-Imports */
  mermaidMaxChars: 20_000,
  /** Knoten bzw. Teilnehmer + Nachrichten eines Mermaid-Imports */
  mermaidMaxNodes: 300,
  /** Punkte pro Freihand-Strich */
  drawMaxPoints: 5000,
  /** Gespeicherter Board-Stand (Yjs) in Bytes */
  boardDocumentMaxBytes: 20 * 1024 * 1024,
  /** Einzelne Speicheranfrage (Änderungen seit dem letzten Speichern) in Bytes */
  boardUpdateMaxBytes: 5 * 1024 * 1024,
  /** Vorschaubild eines Boards in Bytes */
  thumbnailMaxBytes: 512 * 1024,
  /** Gleichzeitige Verbindungen pro Board im Sync-Server */
  syncMaxConnectionsPerBoard: 200,
  /** Gedrosseltes Speichern eines Boards im Sync-Server (ms) */
  syncSaveIntervalMs: 5000,
  /** Zugang offener Verbindungen erneut prüfen (ms) – entzogene Rechte greifen spätestens dann */
  syncRecheckIntervalMs: 60_000,
  /** Sync-Server: Zeitfenster für das Nachrichten-Budget je Verbindung (ms) */
  syncRateWindowMs: 10_000,
  /** Sync-Server: Nachrichten je Verbindung und Zeitfenster (Cursor ~20/s, Ziehen ~60/s) */
  syncMessagesPerWindow: 3000,
  /** Sync-Server: Bytes je Verbindung und Zeitfenster – danach wird getrennt */
  syncBytesPerWindow: 32 * 1024 * 1024,
  /** Sync-Server: Cursor-Kennungen (Awareness-Client-IDs) je Verbindung */
  syncAwarenessClientsPerConnection: 4,
  /** Größe einer Sitzungsnachricht (Timer, Voting, Reaktion …) in Bytes */
  sessionCommandMaxBytes: 16 * 1024,
  /** Längste Laufzeit eines Timers bzw. Votings (ms) */
  timerMaxMs: 60 * 60 * 1000,
  /** Punkte je Person in einem Voting */
  voteMaxPerPerson: 20,
  /** Formen, auf die ein Voting beschränkt werden kann */
  voteMaxScopeShapes: 500,
  /** Reaktionen pro Sekunde und Verbindung */
  reactionsPerSecond: 5,
  /** Zeichen je Kommentar */
  commentMaxLength: 5000,
  /** Kommentare (inkl. Antworten) je Board */
  commentsPerBoard: 2000,
  /** @-Erwähnungen je Kommentar */
  mentionsPerComment: 20,
  /** Kommentare je Person und Minute */
  commentsPerMinute: 30,
  /** KI: Zeichen einer Anfrage */
  aiPromptMaxLength: 2000,
  /** KI: Formen einer Auswahl, deren Texte mitgeschickt werden */
  aiSelectionMaxShapes: 200,
  /** KI: Zeichen je Formtext in der Auswahl */
  aiSelectionTextMaxLength: 500,
  /** KI: Anfragen je Person und Minute */
  aiRequestsPerMinute: 6,
  /** KI: Anfragen je Workspace und Tag – Schutz vor versehentlichen Kosten auf dem eigenen Schlüssel */
  aiRequestsPerDayPerWorkspace: 200,
  /** Abstand der automatischen Board-Versionen (ms) */
  versionSnapshotIntervalMs: 60 * 60 * 1000,
  /** Versionen je Board (älteste automatische fallen weg) */
  versionsMaxPerBoard: 500,
  /** Zeichen im Namen einer Version */
  versionLabelMaxLength: 120,
  /** Pixel eines PNG-Exports (Breite × Höhe) */
  exportMaxPixels: 64_000_000,
  /** Seiten eines PDF-Exports */
  pdfMaxPages: 200,
  /** Größe einer Backup-Datei (Formen + eingebettete Bilder) in Bytes */
  backupMaxBytes: 70 * 1024 * 1024,
  /** Zeichen eines Passworts – mindestens (Länge schlägt Komplexitätsregeln) */
  passwordMinLength: 10,
  /** Zeichen eines Passworts – höchstens (begrenzt die Hash-Arbeit pro Anfrage) */
  passwordMaxLength: 128,
  /** Gültigkeit eines Links zum Zurücksetzen des Passworts in Minuten (einmal nutzbar) */
  passwordResetTtlMinutes: 30,
  /** Zeitfenster der Versuchszähler für Anmeldung, Zurücksetzen und Passwortwechsel (ms) */
  authAttemptWindowMs: 15 * 60 * 1000,
  /** Passwort-Anmeldungen je E-Mail-Adresse im Zeitfenster */
  passwordLoginsPerEmail: 10,
  /** Mails zum Zurücksetzen je E-Mail-Adresse im Zeitfenster – Schutz fremder Postfächer */
  passwordResetMailsPerEmail: 3,
  /** Passwortwechsel-Versuche je Person im Zeitfenster (schützt das aktuelle Passwort vor Raten) */
  passwordChangesPerUser: 10,
  /**
   * Automatische Anmeldelinks nach fehlgeschlagener Passwort-Anmeldung eines Kontos ohne Passwort:
   * höchstens so viele je Adresse im Fenster – Fehlversuche taugen nicht zum Mail-Bombing.
   */
  noPasswordLinkMailsPerEmail: 1,
  /** Zeitfenster dafür (ms) */
  noPasswordLinkMailWindowMs: 15 * 60 * 1000,
  /** Registrierung: Gültigkeit des Bestätigungslinks in Stunden (einmal nutzbar) */
  registrationTtlHours: 24,
  /** Registrierung: falsche Passwörter auf der Bestätigungsseite, danach ist der Link gesperrt */
  registrationConfirmAttempts: 5,
  /** Registrierungen je E-Mail-Adresse im Zeitfenster `authAttemptWindowMs` – Schutz fremder Postfächer */
  registrationsPerEmail: 3,
  /** Registrierungen je IP-Adresse und Minute */
  registrationsPerIpPerMinute: 5,
  /**
   * Mails „Du hast schon ein Konto“ je Adresse im Zeitfenster `authAttemptWindowMs` – wer eine
   * fremde Adresse wiederholt registriert, löst höchstens eine solche Mail aus.
   */
  registrationExistingMailsPerEmail: 1,
  /**
   * Mails „Für diese Adresse gibt es noch kein Konto“ je Adresse im Zeitfenster
   * `authAttemptWindowMs` – ein Anmeldelink für eine fremde Adresse ohne Konto löst höchstens
   * eine solche Mail aus (der Anmeldelink legt keine Konten an).
   */
  noAccountMailsPerEmail: 1,
  /** MCP (ADR-008): aktive API-Tokens je Workspace */
  mcpTokensPerWorkspace: 20,
  /** MCP: Zeichen im Namen eines Tokens */
  mcpTokenNameMaxLength: 60,
  /** MCP: Anfragen (JSON-RPC-Nachrichten) je Token bzw. Verbindung und Minute */
  mcpRequestsPerMinute: 120,
  /** MCP: Größe einer Anfrage an /mcp in Bytes */
  mcpRequestMaxBytes: 1024 * 1024,
  /** MCP: JSON-RPC-Nachrichten je Anfrage (Batch) */
  mcpBatchMaxMessages: 20,
  /** MCP: Anfragen je Workspace und Minute (alle Tokens und Verbindungen zusammen) */
  mcpRequestsPerMinutePerWorkspace: 300,
  /** MCP: schreibende Werkzeuge je Workspace und Minute */
  mcpWritesPerMinutePerWorkspace: 60,
  /** MCP: Stickies je Aufruf von create_sticky bzw. create_frame */
  mcpStickiesPerCall: 50,
  /** MCP: Knoten einer Mindmap je Aufruf (Wurzel nicht mitgezählt) */
  mcpMindmapMaxNodes: 100,
  /** MCP: Tiefe einer Mindmap unter der Wurzel */
  mcpMindmapMaxDepth: 4,
  /** MCP: Formen, die get_board einzeln auflistet */
  mcpBoardShapesListed: 500,
  /** MCP: Zeichen der Textausgabe eines Werkzeugs (get_board, summarize_board) */
  mcpOutputMaxChars: 60_000,
  /** MCP: Boards, deren Inhalt search_boards höchstens durchsucht (zuletzt geändert zuerst) */
  mcpSearchBoardsScanned: 200,
  /** MCP: Treffer je Suche */
  mcpSearchResultsMax: 25,
  /** MCP: Wartezeit auf den Sync-Server je Werkzeug (ms) */
  mcpSyncTimeoutMs: 10_000,
  /** OAuth: Zeichen im Namen einer selbst registrierten App (Zustimmungsseite) */
  oauthClientNameMaxLength: 60,
} as const;

/**
 * Erlaubte Bildtypen für Uploads. Kein SVG: SVG kann Skripte enthalten (XSS).
 * Die Endung wird aus dem Typ abgeleitet, nie aus dem Dateinamen.
 */
export const IMAGE_TYPES = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
} as const;
export type ImageMime = keyof typeof IMAGE_TYPES;

export function isImageMime(mime: string): mime is ImageMime {
  return Object.hasOwn(IMAGE_TYPES, mime);
}

/**
 * Plan-Funktionen erst mit dem Billing (Sprint 8) durchsetzen. Bis dahin bekommen alle Pläne
 * PDF-Export und Versionen wie „business“ (Entscheidung Sprint 5b) und den MCP-Server (ADR-008);
 * Board-Grenzen gelten weiter.
 */
export const PLAN_LIMITS_ENFORCED = false;

/** Limits eines Plans – Aufrufer prüfen immer hierüber, nie direkt gegen PLAN_LIMITS. */
export function limitsFor(plan: Plan, enforced = PLAN_LIMITS_ENFORCED): Readonly<PlanLimits> {
  if (enforced) return PLAN_LIMITS[plan];
  const all = PLAN_LIMITS.business;
  return {
    ...PLAN_LIMITS[plan],
    versionRetentionDays: all.versionRetentionDays,
    pdfExport: all.pdfExport,
    // MCP für alle bis zum Billing (Entscheidung Len, 19.10.2026, ADR-008)
    mcp: all.mcp,
  };
}

/** Prüft ein zählbares Limit; `null` bedeutet unbegrenzt. */
export function isWithinLimit(limit: number | null, current: number): boolean {
  return limit === null || current < limit;
}
