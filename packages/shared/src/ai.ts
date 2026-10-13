/** KI-Anbieter, die ein Workspace wählen kann (Sprint 6). Claude ist Standard. */
export const AI_PROVIDERS = ["anthropic", "mittwald"] as const;
export type AiProviderId = (typeof AI_PROVIDERS)[number];
export const DEFAULT_AI_PROVIDER: AiProviderId = "anthropic";

/** Monat für die Verbrauchszählung, z. B. "2026-10" (UTC). */
export function usageMonth(date = new Date()): string {
  return date.toISOString().slice(0, 7);
}
