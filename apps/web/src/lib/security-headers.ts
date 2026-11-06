/**
 * Sicherheits-Header der Web-App. Die CSP braucht je Anfrage eine neue Nonce und entsteht deshalb
 * im Proxy (src/proxy.ts); die festen Header setzt next.config.ts für alle Antworten – auch für
 * statische Dateien, an denen der Proxy vorbeigeht.
 */

export interface CspOptions {
  nonce: string;
  /** Entwicklung: React braucht eval für Fehler-Stacks, Next die HMR-WebSocket */
  dev: boolean;
  /** Basis-URL des Sync-Servers (ws:// bzw. wss://) */
  syncUrl?: string;
  /** App- und Marketing-Adresse: Formulare und Weiterleitungen danach dürfen dorthin */
  appUrl?: string;
  marketingUrl?: string;
}

function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/**
 * Content-Security-Policy mit Nonce und 'strict-dynamic': Nur Skripte mit der Nonce der Anfrage
 * (Next setzt sie selbst) und was diese nachladen. Styles bleiben 'unsafe-inline' (React-`style`,
 * Canvas-Overlay), Bilder auch als blob:/data: (Einfügen, Export). Einbetten in fremde Seiten ist
 * verboten (Clickjacking).
 */
export function contentSecurityPolicy(options: CspOptions): string {
  const sync = originOf(options.syncUrl);
  const app = originOf(options.appUrl);
  const marketing = originOf(options.marketingUrl);
  const https = app?.startsWith("https://") ?? false;
  const unique = (values: (string | null | false)[]) => [
    ...new Set(values.filter((v): v is string => Boolean(v))),
  ];
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": unique([
      "'self'",
      `'nonce-${options.nonce}'`,
      "'strict-dynamic'",
      options.dev && "'unsafe-eval'",
    ]),
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "blob:", "data:"],
    "font-src": ["'self'", "data:"],
    "connect-src": unique(["'self'", sync, "blob:", "data:", options.dev && "ws:"]),
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    "media-src": ["'self'", "blob:", "data:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": unique(["'self'", app, marketing]),
    "frame-ancestors": ["'none'"],
    "frame-src": ["'none'"],
  };
  const parts = Object.entries(directives).map(([name, values]) => `${name} ${values.join(" ")}`);
  if (https) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

/** Nonce aus der CSP der Anfrage (der Proxy setzt sie als Request-Header), sonst undefined. */
export function nonceFromCsp(csp: string | null): string | undefined {
  return csp ? /'nonce-([A-Za-z0-9+/=]+)'/.exec(csp)?.[1] : undefined;
}

/** Neue Nonce je Anfrage (128 Bit, base64) */
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

/** Feste Header für jede Antwort (next.config.ts). */
export const STATIC_SECURITY_HEADERS: readonly { key: string; value: string }[] = [
  /*
   * HTTPS erzwingen (1 Jahr, auch app.* und sync.*). Browser beachten den Header nur über HTTPS –
   * lokal (http://) und in E2E-Läufen wirkt er nicht. Kein preload: das wäre eine bewusste,
   * schwer umkehrbare Entscheidung für alle Subdomains von wytboard.com.
   */
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value: [
      "camera=()",
      "microphone=()",
      "geolocation=()",
      "payment=()",
      "usb=()",
      "browsing-topics=()",
      // Vollbild für die Präsentation auf dem eigenen Ursprung
      "fullscreen=(self)",
      // Zwischenablage für Kopieren/Einfügen auf dem Board
      "clipboard-read=(self)",
      "clipboard-write=(self)",
    ].join(", "),
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];
