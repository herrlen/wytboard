import { createDb, type Database } from "@wytboard/db";
import { env } from "./env";

// Im Dev-Modus überlebt der Pool Hot-Reloads, sonst gäbe es bei jedem Speichern neue Verbindungen.
const globalForDb = globalThis as unknown as { wytboardDb?: Database };

export const db = globalForDb.wytboardDb ?? createDb(env.DATABASE_URL);
if (env.NODE_ENV !== "production") globalForDb.wytboardDb = db;
