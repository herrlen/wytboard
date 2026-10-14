import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Werte der Design-Tokens für Stellen ohne CSS – z. B. Open-Graph-Bilder, die als PNG gerendert
 * werden und keine CSS-Variablen kennen. Quelle bleibt src/styles/tokens.css (CLAUDE.md, Regel 3);
 * gelesen wird nur der helle :root-Block.
 */
export function parseTokens(css: string): Record<string, string> {
  const root = /:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
  const withoutComments = root.replace(/\/\*[\s\S]*?\*\//g, "");
  const tokens: Record<string, string> = {};
  for (const match of withoutComments.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    const [, name, value] = match;
    if (name && value) tokens[name] = value.trim();
  }
  return tokens;
}

let cached: Record<string, string> | null = null;

/**
 * Liest die Tokens beim Build (Arbeitsverzeichnis apps/web). Nur aus statisch erzeugten Routen
 * aufrufen: Im Standalone-Container liegt src/ nicht mehr bereit.
 */
export function tokenValue(name: `--${string}`): string {
  cached ??= parseTokens(readFileSync(path.join(process.cwd(), "src/styles/tokens.css"), "utf8"));
  const value = cached[name];
  if (!value) throw new Error(`Unbekanntes Design-Token: ${name}`);
  return value;
}
