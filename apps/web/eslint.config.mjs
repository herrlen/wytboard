import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// CLAUDE.md, Regel 3: keine Hex-Farben in Komponenten – nur Design-Tokens.
const HEX = "/#[0-9a-fA-F]{3,8}\\b/";
const noHexMessage =
  "Keine Hex-Werte in Komponenten – Design-Tokens aus src/styles/tokens.css nutzen.";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: `Literal[value=${HEX}]`, message: noHexMessage },
        { selector: `TemplateElement[value.raw=${HEX}]`, message: noHexMessage },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "playwright-report/**",
    "test-results/**",
    // Matomo-Tracker, unverändert aus dem offiziellen Release (docs/DEPLOYMENT.md)
    "public/stat.js",
  ]),
]);
