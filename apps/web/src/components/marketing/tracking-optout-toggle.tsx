"use client";

import { useSyncExternalStore } from "react";
import { ui } from "@/components/ui";
import { useLocale, useT } from "@/i18n/client";
import { browserSignal, hasOptOut, optOutCookie } from "@/lib/tracking-optout";

interface Props {
  /** Stand laut Cookie der Anfrage – damit Server und Browser dasselbe zeigen */
  initialOptedOut: boolean;
  /** Domain-Attribut (wytboard.com), damit der Widerspruch auch in der App gilt */
  cookieDomain?: string | undefined;
  secure: boolean;
}

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const noop = () => () => {};

/**
 * Schalter „Messung auf diesem Gerät deaktivieren/aktivieren“ (Datenschutz Abschnitt 7, ADR-006).
 * Setzt bzw. löscht das notwendige Cookie `wyt_optout=1`; der Tracker liest es vor jedem Aufruf.
 * Ein normaler Knopf mit wechselnder Beschriftung, der Stand steht davor und wird vorgelesen.
 */
export function TrackingOptOutToggle({ initialOptedOut, cookieDomain, secure }: Props) {
  const t = useT();
  const locale = useLocale();
  const optedOut = useSyncExternalStore(
    subscribe,
    () => hasOptOut(document.cookie),
    () => initialOptedOut,
  );
  const signal = useSyncExternalStore(
    noop,
    () => browserSignal(navigator, window as { doNotTrack?: string }),
    () => false,
  );

  const toggle = () => {
    document.cookie = optOutCookie(!optedOut, { domain: cookieDomain, secure });
    for (const listener of listeners) listener();
  };

  const status = signal
    ? t("legal.optout.signal")
    : optedOut
      ? t("legal.optout.off")
      : t("legal.optout.on");

  return (
    <div lang={locale} className={`${ui.notice} my-4 flex flex-col items-start gap-3`}>
      <p id="tracking-optout-status" role="status" className="!mb-0">
        {status}
      </p>
      <button
        type="button"
        onClick={toggle}
        aria-describedby="tracking-optout-status"
        className={`${ui.buttonSecondary} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand`}
      >
        {optedOut ? t("legal.optout.enable") : t("legal.optout.disable")}
      </button>
    </div>
  );
}
