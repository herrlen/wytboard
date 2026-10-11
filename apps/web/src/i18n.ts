import de from "../messages/de.json";

type Messages = typeof de;
type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];
export type MessageKey = Leaves<Messages>;

/** Minimaler Text-Lookup (CLAUDE.md, Regel 8). Weitere Sprachen später. */
export function t(key: MessageKey): string {
  let node: unknown = de;
  for (const part of key.split(".")) node = (node as Record<string, unknown>)[part];
  if (typeof node !== "string") throw new Error(`Fehlender Text: ${key}`);
  return node;
}
