/*
 * Farben des Vorschaubilds für soziale Netzwerke (app/og.png). ImageResponse (Satori) kennt keine
 * CSS-Variablen; die Werte entsprechen den hellen Design-Tokens in src/styles/tokens.css – der
 * Test og-palette.test.ts hält beide gleich.
 */
/* eslint-disable no-restricted-syntax */
export const OG_PALETTE = {
  brand: "#4f46e5",
  surface: "#ffffff",
  "surface-muted": "#f6f6f4",
  border: "#e5e5e2",
  text: "#1c1c1a",
  "text-muted": "#66665f",
  "canvas-bg": "#fbfbf9",
  "sticky-yellow": "#fff3a3",
  "sticky-pink": "#ffc8dc",
  "sticky-blue": "#bfe0ff",
  "sticky-green": "#c6efc4",
  "sticky-violet": "#dccbff",
  "presence-1": "#e5484d",
  "presence-5": "#0d74ce",
  "presence-text": "#ffffff",
} as const;
/* eslint-enable no-restricted-syntax */

export type OgColor = keyof typeof OG_PALETTE;
