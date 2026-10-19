import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Gleicher Alias wie in tsconfig.json (`@/…` → src/)
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: { include: ["src/**/*.test.ts"] },
});
