"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * `false` im Server-HTML und bis React die Seite übernommen hat, danach `true`.
 * Absende-Knöpfe bleiben bis dahin gesperrt: Ein Klick davor würde sonst nichts tun
 * oder das Formular nativ abschicken.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
