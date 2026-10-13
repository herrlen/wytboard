import { anthropicProvider } from "./anthropic.js";
import { fakeProvider } from "./fake.js";
import type { AiProvider } from "./provider.js";

export { ANTHROPIC_MODEL, anthropicProvider, verifyAnthropicKey } from "./anthropic.js";
export { fakeProvider } from "./fake.js";
export { toJsonSchema } from "./json-schema.js";
export {
  AiError,
  parseOutput,
  type AiErrorCode,
  type AiProvider,
  type AiUsage,
  type GenerateOptions,
} from "./provider.js";
export * from "./schemas.js";
export {
  SYSTEM_PROMPT,
  runAiTask,
  type AiTask,
  type AiTaskResult,
  type SelectionItem,
} from "./tasks.js";

/** Anthropic-Schlüssel sehen aus wie „sk-ant-…“ (grobe Prüfung vor dem Anruf bei Anthropic). */
export function looksLikeAnthropicKey(key: string): boolean {
  return /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key);
}

/**
 * Claude mit dem Schlüssel des Workspaces (jeder Workspace bringt seinen eigenen mit). Mit
 * `AI_FAKE=1` (E2E, Entwicklung) der Test-Anbieter ohne Netz.
 */
export function providerFor(
  apiKey: string | null,
  env: { AI_FAKE?: string | undefined },
): AiProvider | null {
  if (env.AI_FAKE === "1") return fakeProvider();
  return apiKey ? anthropicProvider({ apiKey }) : null;
}
