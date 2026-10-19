/*
 * Reine Hilfen für die Reichweitenmessung (lib/analytics.ts, ADR-006): Adressen und Titel, die an
 * Matomo gehen, ohne Kennungen. Ohne Browser- und Next-Abhängigkeit, damit testbar.
 *
 * Grundsatz: Matomo bekommt nur den Host, einen normalisierten Pfad und einen generischen Titel.
 * Board-IDs, Workspace-Kurznamen, UUIDs, Zahlen und Tokens werden zu `:id`; Fragmente (#token=…)
 * fallen immer weg, Query-Parameter auch – auf der Marketing-Domain bleiben nur utm_*.
 */

const UTM = /^utm_(source|medium|campaign|term|content)$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC = /^\d+$/;
/** Lange Zeichenfolgen mit Ziffern (Tokens, IDs); normale Wörter wie „einstellungen“ nicht. */
const TOKEN_LIKE = /^(?=.*\d)[A-Za-z0-9_-]{12,}$/;
/** Segmente nach diesen Pfaden sind immer Kennungen (Board, Share-Link, Workspace …). */
const ID_AFTER = new Set(["b", "s", "w", "invite", "gesperrt"]);
const MAX_UTM_VALUE = 100;

function isIdSegment(segment: string): boolean {
  return UUID.test(segment) || NUMERIC.test(segment) || TOKEN_LIKE.test(segment);
}

/** Pfad ohne Kennungen. `app`: App-Domain (der interne Präfix /app fällt dort weg). */
export function normalisePath(pathname: string, app: boolean): string {
  let path = pathname || "/";
  if (app && (path === "/app" || path.startsWith("/app/"))) path = path.slice(4) || "/";
  const segments = path.split("/").filter(Boolean);
  const out = segments.map((segment, i) => {
    let decoded = segment;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return ":id";
    }
    const previous = segments[i - 1];
    if (app && previous !== undefined && ID_AFTER.has(previous) && i === 1) return ":id";
    if (decoded.includes("@")) return ":id";
    return isIdSegment(decoded) ? ":id" : segment.toLowerCase();
  });
  return `/${out.join("/")}`;
}

/** Nur utm_* (Marketing-Domain), kurz gehalten; alles andere fällt weg. */
function utmQuery(search: string): string {
  const out = new URLSearchParams();
  for (const [key, value] of new URLSearchParams(search)) {
    if (UTM.test(key) && value && !value.includes("@")) out.set(key, value.slice(0, MAX_UTM_VALUE));
  }
  const query = out.toString();
  return query ? `?${query}` : "";
}

export interface Hosts {
  /** Host der App-Domain, z. B. app.wytboard.com (mit Port, falls die Adresse einen hat) */
  appHost: string;
}

const hostOf = (url: URL) => url.host.toLowerCase();

/** Ist der Host einer unserer beiden (App oder Marketing auf derselben Stammdomain)? */
function isOwnHost(host: string, hosts: Hosts): boolean {
  const app = hosts.appHost.toLowerCase();
  if (host === app) return true;
  // Marketing-Domain: der App-Host ohne die erste Ebene (app.wytboard.com → wytboard.com)
  const marketing = app.replace(/^[^.]+\./, "");
  return host === marketing;
}

/** Absolute, normalisierte Adresse für Matomo (setCustomUrl). */
export function normaliseUrl(href: string, hosts: Hosts): string {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return "";
  }
  const app = hostOf(url) === hosts.appHost.toLowerCase();
  const query = app ? "" : utmQuery(url.search);
  return `${url.protocol}//${hostOf(url)}${normalisePath(url.pathname, app)}${query}`;
}

/**
 * Referrer für den ersten Aufruf: eigene Seiten normalisiert, fremde nur mit Herkunft (Suchmaschine
 * oder verlinkende Seite) – nie mit Pfad oder Parametern.
 */
export function normaliseReferrer(referrer: string, hosts: Hosts): string {
  if (!referrer) return "";
  let url: URL;
  try {
    url = new URL(referrer);
  } catch {
    return "";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return "";
  if (isOwnHost(hostOf(url), hosts)) return normaliseUrl(referrer, hosts);
  return `${url.origin}/`;
}

const APP_TITLES: [RegExp, string][] = [
  [/^\/$/, "Start"],
  [/^\/login$/, "Anmelden"],
  [/^\/registrieren$/, "Registrieren"],
  [/^\/registrieren\/bestaetigen$/, "Registrierung bestätigen"],
  [/^\/passwort-(vergessen|neu|festlegen)$/, "Passwort"],
  [/^\/onboarding$/, "Onboarding"],
  [/^\/neu$/, "Neues Board"],
  [/^\/invite\/:id$/, "Einladung"],
  [/^\/b\/:id$/, "Board"],
  [/^\/s\/:id$/, "Geteiltes Board"],
  [/^\/w\/:id$/, "Workspace"],
  [/^\/w\/:id\/einstellungen$/, "Einstellungen"],
  [/^\/w\/:id\/mitglieder$/, "Mitglieder"],
  [/^\/w\/:id\/papierkorb$/, "Papierkorb"],
  [/^\/admin$/, "Betreiber"],
  [/^\/gesperrt\/:id$/, "Gesperrt"],
];

const MARKETING_TITLES: Record<string, string> = {
  "/": "Startseite",
  "/vorlagen": "Vorlagen",
  "/online-whiteboard": "Online-Whiteboard",
  "/mindmap-online": "Mindmap online",
  "/kanban-board-online": "Kanban-Board online",
  "/flussdiagramm-online": "Flussdiagramm online",
  "/miro-alternative": "Miro-Alternative",
  "/impressum": "Impressum",
  "/datenschutz": "Datenschutz",
  "/agb": "AGB",
  "/avv": "AVV",
};

/**
 * Generischer Seitentitel „host/Titel“ (wie Matomos `document.domain + "/" + document.title`), nie
 * mit Board- oder Workspace-Namen. Eingabe ist ein bereits normalisierter Pfad.
 */
export function pageTitle(host: string, path: string, app: boolean): string {
  let title: string;
  if (app) {
    title = APP_TITLES.find(([pattern]) => pattern.test(path))?.[1] ?? "App";
  } else {
    const template = /^\/vorlagen\/([a-z0-9-]{1,64})$/.exec(path);
    title = template ? `Vorlage ${template[1]}` : (MARKETING_TITLES[path] ?? "Seite");
  }
  return `${host.toLowerCase()}/${title}`;
}

/**
 * Anker nach „Board anlegen“ (Server Action leitet auf /b/<id>#neu=<art> weiter): Art ist der
 * Slug der Startvorlage, „eigene-vorlage“ oder „blank“ – nie der Titel.
 */
const CREATED = /^#neu=([a-z0-9-]{1,64})$/;

export function createdMarker(kind: string): string {
  return CREATED.test(`#neu=${kind}`) ? `#neu=${kind}` : "";
}

export function parseCreatedMarker(hash: string): string | null {
  return CREATED.exec(hash)?.[1] ?? null;
}
