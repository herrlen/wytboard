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
  /** Gäste ohne Account per Link */
  guests: boolean;
  /** Share-Links mit Passwort und Ablaufdatum */
  passwordLinks: boolean;
  pdfExport: boolean;
  allTemplates: boolean;
  mcp: boolean;
  sso: boolean;
  auditLog: boolean;
}

export const PLAN_LIMITS: Readonly<Record<Plan, Readonly<PlanLimits>>> = {
  free: {
    editableBoards: 3,
    aiCreditsPerMonth: 10,
    versionRetentionDays: 0,
    guests: false,
    passwordLinks: false,
    pdfExport: false,
    allTemplates: false,
    mcp: false,
    sso: false,
    auditLog: false,
  },
  pro: {
    editableBoards: null,
    aiCreditsPerMonth: 200,
    versionRetentionDays: 30,
    guests: false,
    passwordLinks: false,
    pdfExport: true,
    allTemplates: true,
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
    allTemplates: true,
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
    allTemplates: true,
    mcp: true,
    sso: true,
    auditLog: true,
  },
};

/** Technische Limits, unabhängig vom Plan. */
export const TECH_LIMITS = {
  /** Maximale Größe eines Asset-Uploads in Bytes */
  assetMaxBytes: 20 * 1024 * 1024,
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
  /** Maximale Anzahl Formen pro Einfügen aus der Zwischenablage */
  clipboardMaxShapes: 5000,
} as const;

export function limitsFor(plan: Plan): Readonly<PlanLimits> {
  return PLAN_LIMITS[plan];
}

/** Prüft ein zählbares Limit; `null` bedeutet unbegrenzt. */
export function isWithinLimit(limit: number | null, current: number): boolean {
  return limit === null || current < limit;
}
