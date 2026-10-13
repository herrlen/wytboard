import type { z } from "zod";

import type { AiProviderId } from "@wytboard/shared";

export { AI_PROVIDERS, type AiProviderId } from "@wytboard/shared";

/** Fehlercodes – die Texte dazu stehen in der Web-App (i18n). */
export type AiErrorCode = "refused" | "rate_limited" | "unavailable" | "invalid_output" | "aborted";

export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    /** Technische Ursache für Logs – nie Nutzerinhalte */
    readonly detail?: string,
  ) {
    super(code);
  }
}

export interface AiUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface GenerateOptions<T> {
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  signal?: AbortSignal;
  /** Fortschritt (z. B. „schreibt“), höchstens einige Male pro Sekunde */
  onProgress?: (stage: "thinking" | "writing") => void;
}

/** Ein KI-Anbieter liefert eine geprüfte, schema-gültige Antwort oder wirft AiError. */
export interface AiProvider {
  readonly id: AiProviderId | "fake";
  generate<T>(options: GenerateOptions<T>): Promise<{ value: T; usage: AiUsage }>;
}

/** Antworttext als JSON lesen und mit Zod prüfen. */
export function parseOutput<T>(schema: z.ZodType<T>, raw: string): T {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new AiError("invalid_output", "kein JSON");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new AiError("invalid_output", "Schema verletzt");
  return parsed.data;
}
