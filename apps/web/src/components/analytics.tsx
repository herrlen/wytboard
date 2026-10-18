"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { initMatomo, trackEvent, trackPage } from "@/lib/analytics";

interface Props {
  siteId: string;
  appHost: string;
  nonce?: string | undefined;
}

/**
 * Reichweitenmessung (ADR-006): einmal im Root-Layout, nur wenn Matomo eingeschaltet ist. Zählt
 * jeden Routenwechsel; useSearchParams verlangt eine Suspense-Grenze (im Layout).
 */
export function Analytics({ siteId, appHost, nonce }: Props) {
  const pathname = usePathname();
  const search = useSearchParams();
  useEffect(() => {
    initMatomo({ siteId, appHost, ...(nonce ? { nonce } : {}) });
  }, [siteId, appHost, nonce]);
  useEffect(() => {
    trackPage();
  }, [pathname, search]);
  return null;
}

/** Ein Event beim ersten Anzeigen (z. B. Hinweis „Einladung verschickt“ nach einer Server Action). */
export function TrackEvent({
  category,
  action,
  name,
  value,
}: {
  category: string;
  action: string;
  name?: string;
  value?: number;
}) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    trackEvent(category, action, name, value);
  }, [category, action, name, value]);
  return null;
}
