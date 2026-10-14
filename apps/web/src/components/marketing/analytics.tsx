"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/** Gesetzt = diese Person hat der Statistik widersprochen (Schalter auf /datenschutz). */
export const STAT_OPT_OUT_KEY = "wytboard-stat-opt-out";

type MatomoQueue = unknown[][];
declare global {
  interface Window {
    _paq?: MatomoQueue;
  }
}

export function statOptedOut(): boolean {
  try {
    return window.localStorage.getItem(STAT_OPT_OUT_KEY) === "1";
  } catch {
    return false;
  }
}

function doNotTrack(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.doNotTrack === "1" || nav.globalPrivacyControl === true;
}

/**
 * Reichweitenmessung mit Matomo ohne Cookies (Sprint 7b), nur auf wytboard.com.
 * Lädt erst nach dem Laden der Seite über den eigenen Proxy /stat, nie bei Widerspruch oder
 * „Do Not Track“. Danach zählt jeder Seitenwechsel als Aufruf.
 */
export function Analytics({ siteId }: { siteId: string }) {
  const pathname = usePathname();
  const ready = useRef(false);

  useEffect(() => {
    if (statOptedOut() || doNotTrack()) return;
    if (!ready.current) {
      ready.current = true;
      const paq: MatomoQueue = (window._paq = window._paq ?? []);
      paq.push(["disableCookies"]);
      paq.push(["setDoNotTrack", true]);
      paq.push(["setTrackerUrl", "/stat/m.php"]);
      paq.push(["setSiteId", siteId]);
      paq.push(["trackPageView"]);
      paq.push(["enableLinkTracking"]);

      const load = () => {
        const script = document.createElement("script");
        script.src = "/stat/m.js";
        script.async = true;
        document.head.appendChild(script);
      };
      if (document.readyState === "complete") load();
      else window.addEventListener("load", load, { once: true });
      return;
    }
    // Seitenwechsel ohne Neuladen
    window._paq?.push(["setCustomUrl", window.location.href]);
    window._paq?.push(["setDocumentTitle", document.title]);
    window._paq?.push(["trackPageView"]);
  }, [pathname, siteId]);

  return null;
}
