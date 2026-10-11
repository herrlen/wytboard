/** Gemeinsame Klassen für Formulare – nur Design-Tokens (CLAUDE.md, Regel 3). */
export const ui = {
  input:
    "w-full rounded-ui border border-border bg-surface px-3 py-2 text-text placeholder:text-text-muted focus:outline-2 focus:outline-brand",
  button:
    "inline-flex items-center justify-center gap-2 rounded-ui bg-brand px-4 py-2 font-medium text-brand-contrast hover:bg-brand-hover disabled:opacity-60",
  buttonSecondary:
    "inline-flex items-center justify-center gap-2 rounded-ui border border-border bg-surface-raised px-4 py-2 font-medium text-text hover:bg-surface-muted disabled:opacity-60",
  buttonGhost:
    "inline-flex items-center gap-2 rounded-ui px-2 py-1 text-sm text-text-muted hover:bg-surface-muted hover:text-text",
  card: "rounded-ui border border-border bg-surface-raised shadow-soft",
  label: "text-sm font-medium",
  notice: "rounded-ui border border-border bg-surface-muted px-4 py-3 text-sm",
} as const;
