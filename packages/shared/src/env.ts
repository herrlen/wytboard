import { z } from "zod";

const url = z.url();

/** Server-Env der Web-App. Secrets nur per Env (CLAUDE.md, Regel 6). */
export const webEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: url.default("http://app.localhost:3000"),
  MARKETING_URL: url.default("http://localhost:3000"),
  NEXT_PUBLIC_SYNC_URL: url.default("ws://localhost:3001"),
  DATABASE_URL: url.optional(),
  REDIS_URL: url.optional(),
  AUTH_SECRET: z.string().min(32).optional(),
});
export type WebEnv = z.infer<typeof webEnvSchema>;

export const syncEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: url.optional(),
});
export type SyncEnv = z.infer<typeof syncEnvSchema>;

/** Parst Env und nennt bei Fehlern nur die Variablennamen, nie Werte. */
export function parseEnv<T extends z.ZodType>(
  schema: T,
  source: Record<string, string | undefined>,
): z.infer<T> {
  const result = schema.safeParse(source);
  if (!result.success) {
    const keys = result.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Ungültige Umgebungsvariablen: ${keys}`);
  }
  return result.data;
}
