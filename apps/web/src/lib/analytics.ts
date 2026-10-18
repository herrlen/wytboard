import {
  normalisePath,
  normaliseReferrer,
  normaliseUrl,
  pageTitle,
  parseCreatedMarker,
} from "./analytics-url";
import { measurementBlocked } from "./tracking-optout";

/*
 * Reichweitenmessung im Browser (ADR-006): eigenes Matomo über /stat, ohne Cookies und ohne
 * Auslesen von Browser-Merkmalen (Auflösung, Plugins, Client Hints) und Ladezeiten. Ein Modul für
 * Website und App, damit beide einen Funnel bilden.
 *
 * Widerspruch (lib/tracking-optout.ts): Cookie `wyt_optout=1` vom Schalter der
 * Datenschutzerklärung, Do Not Track oder Global Privacy Control. Geprüft vor dem Start und vor
 * jedem Aufruf – dann lädt kein Tracker und es geht nichts raus. Kein Link-Tracking, kein Heartbeat.
 *
 * - initMatomo(): einmal aus dem Root-Layout (components/analytics.tsx)
 * - trackPage(): bei jedem Routenwechsel; nie doppelt für dieselbe Adresse
 * - trackEvent(): nur für einzelne Aktionen (Klick auf „Export“, Board angelegt …) – NIE aus
 *   Canvas-Interaktionen, Render- oder Pointer-Schleifen.
 * - „Board angelegt“: Die Server Action leitet auf /b/<id>#neu=<art> weiter (eine neue Seite, kein
 *   Routenwechsel); trackPage zählt das Event dort und nimmt den Anker aus der Adresszeile.
 *
 * Nichts landet im Browser-Speicher (keine Cookies, kein local/sessionStorage, Datenschutz §7);
 * das Widerspruchs-Cookie setzt nur der Schalter, gelesen wird es hier.
 *
 * Ohne initMatomo (Matomo aus) sind alle Aufrufe wirkungslos.
 */

type Command = (string | number | boolean)[];
type MatomoWindow = Window & { _paq?: Command[] };

export interface AnalyticsEvent {
  category: string;
  action: string;
  name?: string;
  value?: number;
}

let appHost: string | null = null;
/** Optionen aus initMatomo; gestartet wird erst, wenn nichts widerspricht (start()). */
let options: { siteId: string; appHost: string; nonce?: string } | null = null;
let started = false;
let lastKey: string | null = null;
let lastUrl: string | null = null;
/** Events, die vor dem Seitenaufruf ihrer Seite kamen (Kind-Effekte laufen vor dem Tracker). */
let deferred: AnalyticsEvent[] = [];
const MAX_DEFERRED = 20;

function push(...command: Command): void {
  // Widerspruch kann jederzeit dazukommen (Schalter in einem anderen Tab): vor jedem Aufruf prüfen
  if (measurementBlocked()) return;
  const w = window as MatomoWindow;
  (w._paq ??= []).push(command);
}

const hosts = () => ({ appHost: appHost ?? "" });
const locationKey = () =>
  `${window.location.host}${window.location.pathname}${window.location.search}`;

function send(event: AnalyticsEvent): void {
  const command: Command = ["trackEvent", event.category, event.action];
  if (event.name !== undefined || event.value !== undefined) command.push(event.name ?? "");
  if (event.value !== undefined) command.push(event.value);
  push(...command);
}

/**
 * Matomo einschalten (einmal aus dem Root-Layout). Startet sofort, außer es liegt ein Widerspruch
 * vor – dann beim ersten Seitenaufruf nach dessen Rücknahme.
 */
export function initMatomo(init: { siteId: string; appHost: string; nonce?: string }): void {
  if (options !== null) return;
  options = init;
  start();
}

/** Warteschlange anlegen und /stat.js nachladen (CSP: Nonce bzw. 'strict-dynamic'). */
function start(): boolean {
  if (started) return true;
  if (options === null || measurementBlocked()) return false;
  started = true;
  appHost = options.appHost.toLowerCase();
  push("disableCookies");
  push("disableBrowserFeatureDetection");
  push("disablePerformanceTracking");
  push("setDoNotTrack", true);
  push("setTrackerUrl", "/stat");
  push("setSiteId", options.siteId);
  const script = document.createElement("script");
  script.async = true;
  script.src = "/stat.js";
  if (options.nonce) script.nonce = options.nonce;
  document.head.appendChild(script);
  // CTA-Klicks der Website (data-cta="header|hero|bottom|landing|vorlage"), nie in der App
  if (window.location.host.toLowerCase() !== appHost) {
    document.addEventListener("click", (e) => {
      const target = e.target instanceof Element ? e.target.closest("[data-cta]") : null;
      const position = target?.getAttribute("data-cta");
      if (position) trackEvent("Marketing", "CTA Click", position);
    });
  }
  return true;
}

/** Seitenaufruf für die aktuelle Adresse (aus window.location – im Browser stehen /x, nicht /app/x). */
export function trackPage(): void {
  if (!start()) return;
  const key = locationKey();
  if (key === lastKey) return;
  lastKey = key;
  const url = normaliseUrl(window.location.href, hosts());
  const app = window.location.host.toLowerCase() === appHost;
  const path = normalisePath(window.location.pathname, app);
  const referrer = lastUrl ?? normaliseReferrer(document.referrer, hosts());
  // Immer setzen: sonst nähme Matomo document.referrer ungefiltert
  push("setReferrerUrl", referrer);
  push("setCustomUrl", url);
  push("setDocumentTitle", pageTitle(window.location.host, path, app));
  push("trackPageView");
  lastUrl = url;
  for (const event of deferred) send(event);
  deferred = [];
  const created = app && path.startsWith("/b/") ? parseCreatedMarker(window.location.hash) : null;
  if (created) {
    send({ category: "Board", action: "Created", name: created });
    // Neuladen oder Teilen der Adresse zählt nicht noch einmal
    const { pathname, search } = window.location;
    window.history.replaceState(window.history.state, "", `${pathname}${search}`);
  }
}

/** Einzelne Aktion – ohne personenbezogene Daten und ohne Board-Inhalte. */
export function trackEvent(category: string, action: string, name?: string, value?: number): void {
  // Bei Widerspruch nichts vormerken – auch nicht für später
  if (typeof window === "undefined" || measurementBlocked()) return;
  const event: AnalyticsEvent = { category, action };
  if (name !== undefined) event.name = name;
  if (value !== undefined) event.value = value;
  // Seite noch nicht gezählt (oder Tracker noch nicht gestartet – Hydrierung in anderer Reihenfolge):
  // nach ihrem Seitenaufruf senden. Ist Matomo aus, startet er nie; die Liste bleibt klein.
  if (appHost === null || locationKey() !== lastKey) {
    if (deferred.length < MAX_DEFERRED) deferred.push(event);
  } else send(event);
}
