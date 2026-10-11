import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDb } from "./client.js";

/** Wendet offene Migrationen an. Läuft beim Start des web-Containers vor dem Server. */
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL fehlt");
  process.exit(1);
}

const migrationsFolder = path.join(path.dirname(fileURLToPath(import.meta.url)), "../drizzle");
const db = createDb(url, { max: 1 });

try {
  await migrate(db, { migrationsFolder });
  console.log("Migrationen angewendet");
} catch (error) {
  console.error("Migration fehlgeschlagen:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}
