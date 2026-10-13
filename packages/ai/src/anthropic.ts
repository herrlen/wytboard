import Anthropic from "@anthropic-ai/sdk";
import { toJsonSchema } from "./json-schema.js";
import { AiError, parseOutput, type AiProvider, type GenerateOptions } from "./provider.js";

export const ANTHROPIC_MODEL = "claude-opus-5-5";
/** Beta für `fallbacks: "default"` (serverseitiger Fallback bei Ablehnung durch Klassifikatoren) */
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
const MAX_TOKENS = 16_000;

/**
 * Claude API: Streaming (lange Antworten laufen nicht in HTTP-Timeouts), Structured Output über
 * ein JSON-Schema, Prüfung mit Zod. Ablehnungen, Rate-Limits und Netzfehler werden zu AiError.
 */
export function anthropicProvider(options: {
  apiKey: string;
  model?: string;
  /** Nur für Tests: eigener Client */
  client?: Anthropic;
}): AiProvider {
  const client = options.client ?? new Anthropic({ apiKey: options.apiKey, maxRetries: 2 });
  const model = options.model ?? ANTHROPIC_MODEL;

  return {
    id: "anthropic",
    async generate<T>({ system, prompt, schema, signal, onProgress }: GenerateOptions<T>) {
      try {
        onProgress?.("thinking");
        const stream = client.beta.messages.stream(
          {
            model,
            max_tokens: MAX_TOKENS,
            betas: [FALLBACK_BETA],
            fallbacks: "default",
            system,
            messages: [{ role: "user", content: prompt }],
            output_config: {
              effort: "medium",
              format: { type: "json_schema", schema: toJsonSchema(schema) },
            },
          },
          { signal },
        );
        let writing = false;
        stream.on("text", () => {
          if (writing) return;
          writing = true;
          onProgress?.("writing");
        });
        const message = await stream.finalMessage();
        if (message.stop_reason === "refusal") throw new AiError("refused");
        if (message.stop_reason === "max_tokens") throw new AiError("invalid_output", "max_tokens");
        const raw = message.content
          .flatMap((block) => (block.type === "text" ? [block.text] : []))
          .join("");
        return {
          value: parseOutput(schema, raw),
          usage: {
            inputTokens: message.usage.input_tokens,
            outputTokens: message.usage.output_tokens,
          },
        };
      } catch (error) {
        throw toAiError(error);
      }
    },
  };
}

/**
 * Schlüssel prüfen, ohne Tokens zu verbrauchen (Modell-Info abrufen). `invalid` = Anthropic lehnt
 * den Schlüssel ab, `unavailable` = Anthropic gerade nicht erreichbar.
 */
export async function verifyAnthropicKey(
  apiKey: string,
  client: Anthropic = new Anthropic({ apiKey, maxRetries: 1 }),
): Promise<"ok" | "invalid" | "unavailable"> {
  try {
    await client.models.retrieve(ANTHROPIC_MODEL);
    return "ok";
  } catch (error) {
    if (
      error instanceof Anthropic.AuthenticationError ||
      error instanceof Anthropic.PermissionDeniedError
    )
      return "invalid";
    return "unavailable";
  }
}

function toAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  if (error instanceof Anthropic.APIUserAbortError) return new AiError("aborted");
  if (error instanceof Anthropic.RateLimitError) return new AiError("rate_limited", "429");
  if (
    error instanceof Anthropic.AuthenticationError ||
    error instanceof Anthropic.PermissionDeniedError
  )
    return new AiError("invalid_key", `HTTP ${error.status}`);
  if (error instanceof Anthropic.APIConnectionError)
    return new AiError("unavailable", "Verbindung");
  if (error instanceof Anthropic.APIError)
    return new AiError("unavailable", `HTTP ${error.status ?? "?"}`);
  return new AiError("unavailable", error instanceof Error ? error.name : "unbekannt");
}
