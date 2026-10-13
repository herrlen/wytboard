// Einmaliger Test mit echtem Modell (kostet wenige Cent):
//   ANTHROPIC_API_KEY=… pnpm --filter @wytboard/ai smoke ["Anfrage"]
// Gibt nur die erzeugte Board-Beschreibung und den Verbrauch aus – nie den Schlüssel.
import { anthropicProvider, runAiTask } from "../dist/index.js";

const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) {
  console.error("ANTHROPIC_API_KEY fehlt.");
  process.exit(1);
}
const prompt = process.argv[2] ?? "Erstelle eine Kampagnen-Roadmap Q1";
const started = Date.now();
const { result, usage } = await runAiTask(anthropicProvider({ apiKey }), {
  type: "board",
  prompt,
  format: "auto",
});
console.log(JSON.stringify(result, null, 2));
console.log(
  `\n${((Date.now() - started) / 1000).toFixed(1)} s, ${usage.inputTokens} Tokens rein, ${usage.outputTokens} Tokens raus`,
);
