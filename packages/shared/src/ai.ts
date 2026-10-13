/** Monat für die Verbrauchszählung der KI, z. B. "2026-10" (UTC). */
export function usageMonth(date = new Date()): string {
  return date.toISOString().slice(0, 7);
}
