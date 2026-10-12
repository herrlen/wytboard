import { parseEnv, webEnvSchema } from "@wytboard/shared";

// Beim `next build` gibt es keine Secrets; Platzhalter, echte Werte kommen zur Laufzeit.
const isBuild = process.env.NEXT_PHASE === "phase-production-build";
const buildPlaceholders = isBuild
  ? {
      DATABASE_URL: "postgres://build:build@localhost:5432/build",
      AUTH_SECRET: "build-placeholder-build-placeholder-xx",
      SYNC_SECRET: "build-placeholder-build-placeholder-xx",
    }
  : {};

export const env = parseEnv(webEnvSchema, { ...buildPlaceholders, ...process.env });
