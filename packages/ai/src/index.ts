import { anthropicProvider } from "./anthropic.js";
import { fakeProvider } from "./fake.js";
import { mittwaldProvider } from "./mittwald.js";
import type { AiProvider, AiProviderId } from "./provider.js";

export { ANTHROPIC_MODEL, anthropicProvider } from "./anthropic.js";
export { fakeProvider } from "./fake.js";
export { toJsonSchema } from "./json-schema.js";
export { mittwaldProvider } from "./mittwald.js";
export {
  AI_PROVIDERS,
  AiError,
  parseOutput,
  type AiErrorCode,
  type AiProvider,
  type AiProviderId,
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

/** KI-Einstellungen aus der Umgebung (alle optional – ohne Schlüssel kein Anbieter). */
export interface AiEnv {
  ANTHROPIC_API_KEY?: string | undefined;
  MITTWALD_AI_API_KEY?: string | undefined;
  MITTWALD_AI_BASE_URL?: string | undefined;
  MITTWALD_AI_MODEL?: string | undefined;
  AI_FAKE?: string | undefined;
}

/** Anbieter, die eingerichtet sind (mit Test-Anbieter stehen alle zur Wahl). */
export function configuredProviders(env: AiEnv): AiProviderId[] {
  if (env.AI_FAKE === "1") return ["anthropic", "mittwald"];
  const out: AiProviderId[] = [];
  if (env.ANTHROPIC_API_KEY) out.push("anthropic");
  if (env.MITTWALD_AI_API_KEY && env.MITTWALD_AI_BASE_URL && env.MITTWALD_AI_MODEL)
    out.push("mittwald");
  return out;
}

/** Anbieter für einen Workspace oder null, wenn er nicht eingerichtet ist. */
export function providerFor(id: AiProviderId, env: AiEnv): AiProvider | null {
  if (env.AI_FAKE === "1") return fakeProvider();
  if (id === "anthropic" && env.ANTHROPIC_API_KEY)
    return anthropicProvider({ apiKey: env.ANTHROPIC_API_KEY });
  if (
    id === "mittwald" &&
    env.MITTWALD_AI_API_KEY &&
    env.MITTWALD_AI_BASE_URL &&
    env.MITTWALD_AI_MODEL
  )
    return mittwaldProvider({
      apiKey: env.MITTWALD_AI_API_KEY,
      baseUrl: env.MITTWALD_AI_BASE_URL,
      model: env.MITTWALD_AI_MODEL,
    });
  return null;
}
