import type { AiProvider, GenerateOptions } from "./provider.js";
import { boardResult, clusterResult, ideasResult, summaryResult } from "./schemas.js";

/**
 * Test-Anbieter (E2E, lokale Entwicklung ohne Schlüssel, `AI_FAKE=1`): feste, schema-gültige
 * Antworten ohne Netz. Nie im Live-Betrieb.
 */
export function fakeProvider(): AiProvider {
  return {
    id: "fake",
    async generate<T>({ prompt, schema, onProgress }: GenerateOptions<T>) {
      onProgress?.("thinking");
      onProgress?.("writing");
      const usage = { inputTokens: 0, outputTokens: 0 };
      const ids = [...prompt.matchAll(/<inhalt id="([^"]+)">/g)].map((m) => m[1]!);
      let value: unknown;
      if (schema === (boardResult as unknown)) {
        value = {
          board: {
            kind: "roadmap",
            title: "Kampagnen-Roadmap Q1",
            phases: [
              { name: "Januar", items: ["Zielgruppe schärfen", "Budget festlegen"] },
              { name: "Februar", items: ["Kreativ-Konzept", "Landingpage bauen"] },
              { name: "März", items: ["Kampagne starten", "Ergebnisse auswerten"] },
            ],
          },
        };
      } else if (schema === (clusterResult as unknown)) {
        const half = Math.ceil(ids.length / 2);
        value = {
          groups: [
            { title: "Gruppe A", ids: ids.slice(0, half) },
            { title: "Gruppe B", ids: ids.slice(half) },
          ].filter((g) => g.ids.length > 0),
        };
      } else if (schema === (summaryResult as unknown)) {
        value = { title: "Zusammenfassung", summary: `• ${ids.length} Einträge ausgewertet` };
      } else if (schema === (ideasResult as unknown)) {
        value = { ideas: ["Neue Idee 1", "Neue Idee 2", "Neue Idee 3"] };
      }
      return { value: schema.parse(value), usage };
    },
  };
}
