import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  poweredByHeader: false,
  // Yjs nur einmal laden (API-Routen und Server-Rendering teilen sich die Instanz)
  serverExternalPackages: ["yjs"],
};

export default nextConfig;
