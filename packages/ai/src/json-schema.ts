import { z } from "zod";

/** Schlüsselwörter, die Structured Outputs nicht (zuverlässig) unterstützen – Zod prüft sie danach. */
const DROP = new Set([
  "$schema",
  "maxLength",
  "minLength",
  "maxItems",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "pattern",
  "format",
]);

function clean(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(clean);
  if (!node || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    if (DROP.has(key)) continue;
    // Nur minItems 0/1 werden unterstützt
    if (key === "minItems" && typeof value === "number" && value > 1) continue;
    out[key] = clean(value);
  }
  if (out.type === "object") {
    out.additionalProperties = false;
    const props = out.properties as Record<string, unknown> | undefined;
    if (props) out.required = Object.keys(props);
  }
  return out;
}

/** JSON-Schema für `output_config.format` bzw. `response_format` aus einem Zod-Schema. */
export function toJsonSchema(schema: z.ZodType): Record<string, unknown> {
  return clean(z.toJSONSchema(schema, { target: "draft-7" })) as Record<string, unknown>;
}
