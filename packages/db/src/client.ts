import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/index.js";

export function createDb(databaseUrl: string, options: { max?: number } = {}) {
  // NOTICE-Meldungen (z. B. "relation already exists, skipping") nicht ins Log schreiben.
  const sql = postgres(databaseUrl, { max: options.max ?? 10, onnotice: () => {} });
  return drizzle(sql, { schema, casing: "snake_case" });
}

export type Database = ReturnType<typeof createDb>;

/** Datenbank oder laufende Transaktion – Abfragen funktionieren mit beidem. */
export type Executor = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];
