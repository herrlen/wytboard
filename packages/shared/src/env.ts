import { z } from "zod";

const url = z.url();
const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);
const optionalString = z.preprocess(emptyToUndefined, z.string().optional());
/** Leer oder nur Leerzeichen = nicht gesetzt (so lässt sich ein Wert per " " wieder ausschalten). */
const blankToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

/**
 * Kommagetrennte E-Mail-Liste → kleingeschriebene, getrimmte Adressen ohne Leereinträge.
 * Ungültige Einträge lassen den Start scheitern (Fehler nennt nur den Variablennamen).
 */
export const emailListSchema = z.preprocess(
  (v) =>
    typeof v === "string"
      ? v
          .split(",")
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean)
      : [],
  z.array(z.email()),
);

/**
 * Proxys vor der App, deren Einträge in X-Forwarded-For übersprungen werden (IP oder CIDR,
 * kommagetrennt). Vorgabe: private Netze – Annahme für mittwald: Der Ingress steht im privaten
 * Netz und hängt die echte Client-IP hinten an X-Forwarded-For an. Die erste Adresse von rechts,
 * die keinem dieser Netze angehört, gilt als Client (ein vom Client mitgeschickter Header davor
 * zählt nicht).
 */
export const DEFAULT_TRUSTED_PROXIES = [
  "127.0.0.0/8",
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "100.64.0.0/10",
  "::1/128",
  "fc00::/7",
  "fe80::/10",
] as const;

const proxyListSchema = z.preprocess(
  (v) =>
    typeof v === "string" && v.trim()
      ? v
          .split(",")
          .map((e) => e.trim())
          .filter(Boolean)
      : [...DEFAULT_TRUSTED_PROXIES],
  z.array(z.string().regex(/^[0-9a-fA-F:.]+(?:\/\d{1,3})?$/)),
);

/** Server-Env der Web-App. Secrets nur per Env (CLAUDE.md, Regel 6). */
export const webEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: url.default("http://app.localhost:3000"),
  MARKETING_URL: url.default("http://localhost:3000"),
  NEXT_PUBLIC_SYNC_URL: url.default("ws://localhost:3001"),
  /**
   * Sync-Server aus Sicht der Web-App (MCP-Schreibzugriffe, ADR-008), z. B. ws://sync:3001 im
   * Stack. Leer = NEXT_PUBLIC_SYNC_URL (geht dann über die öffentliche Adresse).
   */
  SYNC_INTERNAL_URL: z.preprocess(blankToUndefined, url.optional()),
  DATABASE_URL: url,
  REDIS_URL: z.preprocess(emptyToUndefined, url.optional()),
  AUTH_SECRET: z.string().min(32),
  /**
   * Master-Keys der Feldverschlüsselung (SECURITY.md): `k1:<base64 32 Byte>`, kommagetrennt,
   * der erste ist aktiv, weitere nur zum Entschlüsseln (Rotation). Geprüft beim ersten Gebrauch
   * (`apps/web/src/lib/crypto.ts`). Leer = Übergangs-Key aus AUTH_SECRET.
   */
  ENCRYPTION_KEYS: optionalString,
  /** Gesetzt (z. B. "wytboard.com") = Session-Cookie gilt für alle Subdomains */
  COOKIE_DOMAIN: optionalString,
  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  SMTP_HOST: z.string().default("localhost"),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1026),
  SMTP_USER: optionalString,
  SMTP_PASSWORD: optionalString,
  MAIL_FROM: z.string().default("wytboard <no-reply@wytboard.com>"),
  MAIL_REPLY_TO: optionalString,
  /** Rate-Limits in Produktion; "off" nur für E2E-Tests gegen den Produktions-Build */
  RATE_LIMITS: z.enum(["on", "off"]).default("on"),
  /** Ablage für Uploads und Vorschaubilder (Volume `assets` im Container) */
  ASSETS_DIR: z.string().min(1).default("/data/assets"),
  /** Signiert Sync-Tickets; muss in web und sync gleich sein */
  SYNC_SECRET: z.string().min(32),
  /*
   * KI (Sprint 6): Jeder Workspace hinterlegt seinen eigenen Anthropic-Schlüssel (verschlüsselt in
   * der Datenbank mit ENCRYPTION_KEYS) – keine Server-Variable nötig.
   * "1" = Test-Anbieter mit festen Antworten (E2E, Entwicklung) – nie im Live-Betrieb.
   */
  AI_FAKE: optionalString,
  /**
   * "true" = wytboard.com darf in Suchmaschinen (robots.txt, Meta-Robots, Sitemap). Bis zum
   * Livegang (Sprint 7b) aus. Optional, jeder andere Wert gilt als aus.
   */
  SITE_INDEXABLE: z.preprocess((v) => v === "true", z.boolean()).default(false),
  /**
   * Betreiber-Zugang /admin (ADR-003): kommagetrennte Adressen, nie im Code. Leer = niemand.
   * Diese Personen sehen Kennzahlen und Owner-Kontakt aller Workspaces, nie Board-Inhalte.
   */
  SUPERADMIN_EMAILS: emailListSchema,
  /**
   * Test-Konten (ADR-007): kommagetrennte Adressen, die sich trotz Freemail-Domain registrieren
   * und einladen lassen – ohne Betreiber-Rechte. Leer = niemand. Nie im Code.
   */
  TESTER_EMAILS: emailListSchema,
  /** Siehe DEFAULT_TRUSTED_PROXIES; leer = private Netze */
  TRUSTED_PROXIES: proxyListSchema,
  /*
   * Reichweitenmessung mit dem eigenen Matomo (Sprint 7b, ADR-006): nur wenn alle drei gesetzt
   * sind. Der Browser spricht nur mit /stat und /stat.js; die Web-App reicht serverseitig weiter.
   * MATOMO_TOKEN gehört einem Benutzer mit Schreibrecht nur auf diese Site, nie einem Superuser.
   */
  MATOMO_URL: z.preprocess(blankToUndefined, url.optional()),
  MATOMO_SITE_ID: z.preprocess(
    blankToUndefined,
    z
      .string()
      .regex(/^\d{1,6}$/)
      .optional(),
  ),
  MATOMO_TOKEN: z.preprocess(blankToUndefined, z.string().min(16).optional()),
});
export type WebEnv = z.infer<typeof webEnvSchema>;

export const syncEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: url,
  /** Signiert Sync-Tickets; muss in web und sync gleich sein */
  SYNC_SECRET: z.string().min(32),
});
export type SyncEnv = z.infer<typeof syncEnvSchema>;

/** Parst Env und nennt bei Fehlern nur die Variablennamen, nie Werte. */
export function parseEnv<T extends z.ZodType>(
  schema: T,
  source: Record<string, string | undefined>,
): z.infer<T> {
  const result = schema.safeParse(source);
  if (!result.success) {
    const keys = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Ungültige Umgebungsvariablen: ${keys}`);
  }
  return result.data;
}
