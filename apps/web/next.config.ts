import path from "node:path";
import type { NextConfig } from "next";
import { STATIC_SECURITY_HEADERS } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  poweredByHeader: false,
  // Yjs nur einmal laden (API-Routen und Server-Rendering teilen sich die Instanz)
  serverExternalPackages: ["yjs"],
  // Feste Sicherheits-Header für alle Antworten; die CSP (mit Nonce) setzt src/proxy.ts
  async headers() {
    return [{ source: "/:path*", headers: [...STATIC_SECURITY_HEADERS] }];
  },
};

export default nextConfig;
