import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/index.js";

export function createDb(databaseUrl: string, options: { max?: number } = {}) {
  const sql = postgres(databaseUrl, { max: options.max ?? 10 });
  return drizzle(sql, { schema, casing: "snake_case" });
}

export type Database = ReturnType<typeof createDb>;
