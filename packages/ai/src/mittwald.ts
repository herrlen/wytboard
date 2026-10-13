import { toJsonSchema } from "./json-schema.js";
import { AiError, parseOutput, type AiProvider, type GenerateOptions } from "./provider.js";

/**
 * mittwald AI-Hosting (EU): OpenAI-kompatible Chat-Completions-Schnittstelle. Basis-URL und Modell
 * kommen aus dem mStudio (Env), werden hier nicht geraten. Antwort im JSON-Schema-Modus, Prüfung
 * mit demselben Zod-Schema wie bei Claude.
 */
export function mittwaldProvider(options: {
  apiKey: string;
  baseUrl: string;
  model: string;
  /** Nur für Tests */
  fetch?: typeof fetch;
}): AiProvider {
  const doFetch = options.fetch ?? fetch;
  const url = `${options.baseUrl.replace(/\/+$/, "")}/chat/completions`;

  return {
    id: "mittwald",
    async generate<T>({ system, prompt, schema, signal, onProgress }: GenerateOptions<T>) {
      onProgress?.("thinking");
      let response: Response;
      try {
        response = await doFetch(url, {
          method: "POST",
          signal: signal ?? null,
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${options.apiKey}`,
          },
          body: JSON.stringify({
            model: options.model,
            temperature: 0.4,
            messages: [
              { role: "system", content: system },
              { role: "user", content: prompt },
            ],
            response_format: {
              type: "json_schema",
              json_schema: { name: "antwort", strict: true, schema: toJsonSchema(schema) },
            },
          }),
        });
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw new AiError("aborted");
        throw new AiError("unavailable", "Verbindung");
      }
      if (response.status === 429) throw new AiError("rate_limited", "429");
      if (!response.ok) throw new AiError("unavailable", `HTTP ${response.status}`);
      onProgress?.("writing");
      const data = (await response.json().catch(() => null)) as {
        choices?: { message?: { content?: string | null; refusal?: string | null } }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      } | null;
      const message = data?.choices?.[0]?.message;
      if (message?.refusal) throw new AiError("refused");
      if (typeof message?.content !== "string") throw new AiError("invalid_output", "leer");
      return {
        value: parseOutput(schema, message.content),
        usage: {
          inputTokens: data?.usage?.prompt_tokens ?? 0,
          outputTokens: data?.usage?.completion_tokens ?? 0,
        },
      };
    },
  };
}
